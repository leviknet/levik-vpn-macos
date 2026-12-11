import { createHash, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { DesktopLocale } from "../../shared/locale";
import type { DiagnosisSummary } from "../../shared/contracts";
import { CHECK_SITES, isKnownSite, type KnownSite, type SiteTrialAction, type SiteStatus, type SiteTrialView } from "../../shared/serviceCheck";
import type { ServiceRoutePolicy, ServiceRouteStatus, ServiceRouteTarget, ServiceRouteFallback } from "../../shared/serviceRoutes";
import { parseFallback, parseTarget } from "../vpn/serviceRoutes";
import type { FileSecureStore } from "../security/secureStore";

interface Override { id: string; route: ServiceRouteTarget; fallback: ServiceRouteFallback }
interface Attempt {
  id: string; site: KnownSite; revision: number; country: string; previous: Override | null;
  startedAt: number; ruleId: string | null;
}
interface Snapshot {
  revision: number; own: Override | null; available: boolean; exits: Map<string, string>;
}
export type RuleWrite = {
  expectedRevision: number; idempotencyKey: string;
} & ({
  op: "upsert"; rule: { subject: { kind: "service"; id: KnownSite }; scope: { kind: "devices"; deviceIds: string[] };
    route: ServiceRouteTarget; fallback: ServiceRouteFallback; includeSu: false };
} | { op: "reset"; subject: { kind: "service"; id: KnownSite }; deviceIds: string[] });

export interface SiteTrialContext {
  token: string;
  device: string;
  locale: DesktopLocale;
  sameSession(): boolean;
  current(): boolean;
  read(): Promise<unknown>;
  write(change: RuleWrite): Promise<unknown>;
  refresh(): Promise<void>;
  live(): { policy: ServiceRoutePolicy | undefined; status: ServiceRouteStatus | null | undefined; country: string | null } | null;
  check(site: KnownSite): Promise<SiteStatus>;
}

const uuid = (s: unknown): s is string => typeof s === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const country = (s: unknown): s is string => typeof s === "string" && /^[A-Z]{2}$/.test(s);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const validRevision = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const maxAge = 30 * 60_000;

function override(value: unknown): Override | null {
  if (!record(value) || !uuid(value.id) || !record(value.route) || !record(value.fallback)) return null;
  const route = parseTarget(value.route), fallback = parseFallback(value.fallback);
  return route && fallback ? { id: value.id, route, fallback } : null;
}

/** Never pass the server's full rule set, hardware IDs or endpoints to the renderer. */
function snapshot(value: unknown, device: string, site: KnownSite): Snapshot | null {
  if (!record(value) || value.ok !== true || !validRevision(value.revision) || !Array.isArray(value.rules)
    || !Array.isArray(value.devices) || !Array.isArray(value.exits) || !Array.isArray(value.catalog)) return null;
  const selected = value.devices.filter((item: unknown) => record(item) && item.current === true);
  const ownDevice: unknown = selected[0];
  if (selected.length !== 1 || !record(ownDevice) || ownDevice.id !== device) return null;
  const host = CHECK_SITES[site].host;
  const catalog = value.catalog.some((item: unknown) => record(item) && item.id === site && Array.isArray(item.domains)
    && item.domains.some((d: unknown) => typeof d === "string" && (host === d || host.endsWith("." + d))));
  const exits = new Map<string, string>();
  for (const exit of value.exits) {
    if (record(exit) && exit.state === "enabled" && exit.role === "ordinary" && country(exit.countryCode)
      && typeof exit.exitId === "string") exits.set(exit.exitId, exit.countryCode);
  }
  let own: Override | null = null;
  for (const item of value.rules) {
    if (!record(item) || !record(item.subject) || !record(item.scope)) return null;
    if (item.subject.kind !== "service" || item.subject.id !== site || item.scope.kind === "all") continue;
    if (item.scope.kind !== "devices" || !Array.isArray(item.scope.deviceIds)) return null;
    if (!item.scope.deviceIds.includes(device)) continue;
    if (own || item.scope.deviceIds.length !== 1 || item.includeSu === true) return null;
    own = override(item);
    if (!own) return null;
  }
  return { revision: value.revision, own, exits, available: value.registryAvailable === true && catalog &&
    ["applied", "waiting", "unavailable"].includes(String(ownDevice.state)) };
}

function matches(domain: string, host: string): boolean {
  return domain === "full:" + host || domain.startsWith("domain:")
    && (host === domain.slice(7) || host.endsWith("." + domain.slice(7)));
}

function possible(data: Snapshot, live: ReturnType<SiteTrialContext["live"]>, site: KnownSite): string[] {
  const policy = live?.policy, status = live?.status;
  if (!policy || !data.available || policy.revision !== data.revision || !status ||
    status.revision !== policy.revision || status.fingerprint !== policy.fingerprint
    || !["applied", "unavailable"].includes(status.state)) return [];
  const host = CHECK_SITES[site].host;
  // A more specific domain override wins over the temporary service rule.
  if (policy.rules.some((rule) => rule.source === "domain" &&
    rule.domains.some((d) => matches(d, host) || d.startsWith("regexp:")))) return [];
  const rule = policy.rules.find((item) => item.source === "service" && item.domains.some((d) => matches(d, host)));
  const current = status.routes.find((item) => item.id === rule?.id)?.exitId;
  const exclude = new Set([live.country, rule?.route.countryCode,
    policy.exits.find((exit) => exit.exitId === current)?.countryCode]);
  const exits = policy.exits.filter((exit) => exit.state === "enabled" && data.exits.get(exit.exitId) === exit.countryCode);
  for (const prior of [data.own?.route, data.own?.fallback]) {
    if (prior?.kind === "country" && !exits.some((exit) => exit.countryCode === prior.countryCode)) return [];
    if (prior?.kind === "exit" && !exits.some((exit) => exit.exitId === prior.exitId)) return [];
  }
  return [...new Set(exits.map((exit) => exit.countryCode).filter((code) => !exclude.has(code)))];
}

function changedByUs(data: Snapshot, trial: Attempt): boolean {
  return !!trial.ruleId && data.own?.id === trial.ruleId && data.own.route.kind === "country"
    && data.own.route.countryCode === trial.country && data.own.fallback.kind === "block";
}

function mutation(trial: Attempt, device: string, undoAt?: number): RuleWrite {
  const subject = { kind: "service" as const, id: trial.site };
  const meta = { expectedRevision: undoAt ?? trial.revision, idempotencyKey: undoAt === undefined ? trial.id : randomUUID() };
  if (undoAt !== undefined && !trial.previous) return { ...meta, op: "reset", subject, deviceIds: [device] };
  const previous = undoAt !== undefined ? trial.previous : null;
  return { ...meta, op: "upsert", rule: { subject, scope: { kind: "devices", deviceIds: [device] }, includeSu: false,
    route: previous?.route ?? { kind: "country", countryCode: trial.country }, fallback: previous?.fallback ?? { kind: "block" } } };
}

function receipt(live: ReturnType<SiteTrialContext["live"]>, trial: Attempt): "wait" | "active" | "failed" {
  const policy = live?.policy, status = live?.status;
  if (!status || status.revision <= trial.revision) return "wait";
  if (["suspended", "error", "unsupported"].includes(status.state)) return "failed";
  if (!policy || status.revision !== policy.revision || status.fingerprint !== policy.fingerprint) return "wait";
  const report = status.routes.find((item) => item.id === trial.ruleId);
  if (!report || status.state === "pending") return "wait";
  const rule = policy.rules.find((item) => item.id === trial.ruleId);
  return status.state === "applied" && report.state === "active" && rule?.source === "service"
    && rule.route.kind === "country" && rule.route.countryCode === trial.country
    && rule.domains.some((d) => matches(d, CHECK_SITES[trial.site].host))
    && policy.exits.some((exit) => exit.exitId === report.exitId && exit.countryCode === trial.country)
    ? "active" : "failed";
}

function view(trial: Attempt, state: SiteTrialView["state"]): SiteTrialView {
  return { id: trial.id, site: trial.site, country: trial.country, state };
}

function result(ctx: SiteTrialContext, verdict: string, ru: string, en: string, trial?: SiteTrialView): DiagnosisSummary {
  return { verdict, text: ctx.locale === "en" ? en : ru, action: null, actionLabel: null, ...(trial ? { trial } : {}) };
}

function changed(ctx: SiteTrialContext): DiagnosisSummary {
  return result(ctx, "SITE_RULE_CHANGED", "Правила или подключение изменились. Проверьте текущий маршрут в кабинете.",
    "The rules or connection changed. Review the current route in your account.");
}

function pending(ctx: SiteTrialContext, trial: Attempt): DiagnosisSummary {
  return result(ctx, "SITE_RULE_PENDING", "Изменение не подтверждено. Повторите проверку или верните прежнее правило.",
    "The change is unconfirmed. Verify again or restore your previous rule.", view(trial, "pending"));
}

/** Only a validated, single-device service override is persisted. The device and
 * the signed-in session are part of the encrypted store's lookup key. */
export class SiteTrial {
  private offer: { key: string; value: Attempt } | null = null;

  constructor(private readonly storage: Pick<FileSecureStore, "get" | "put" | "remove">) {}

  private key(ctx: SiteTrialContext): string {
    return "service_trial_" + createHash("sha256").update(ctx.device + ":" + ctx.token).digest("hex").slice(0, 32);
  }

  private async save(ctx: SiteTrialContext, attempt: Attempt): Promise<void> {
    const bytes = Buffer.from(JSON.stringify(attempt));
    try { await this.storage.put(this.key(ctx), bytes); } finally { bytes.fill(0); }
  }

  private async load(ctx: SiteTrialContext): Promise<Attempt | null> {
    const bytes = await this.storage.get(this.key(ctx));
    if (!bytes) return null;
    try {
      const row: unknown = JSON.parse(bytes.toString("utf8"));
      if (!record(row) || !uuid(row.id) || !isKnownSite(row.site) || !country(row.country)
        || !validRevision(row.revision) || !validRevision(row.startedAt) || row.startedAt > Date.now()
        || row.ruleId !== null && !uuid(row.ruleId)) return null;
      if (Date.now() - row.startedAt > maxAge) {
        await this.storage.remove(this.key(ctx));
        return null;
      }
      const previous = override(row.previous);
      if (row.previous !== null && !previous) return null;
      return { id: row.id, site: row.site, country: row.country, revision: row.revision, previous,
        ruleId: row.ruleId, startedAt: row.startedAt };
    } finally { bytes.fill(0); }
  }

  async resume(ctx: SiteTrialContext): Promise<DiagnosisSummary | null> {
    const trial = await this.load(ctx).catch(() => null);
    return trial && ctx.sameSession() ? pending(ctx, trial) : null;
  }

  async propose(ctx: SiteTrialContext, site: KnownSite): Promise<SiteTrialView | null> {
    this.offer = null;
    if (!ctx.live()?.policy || !ctx.current() || await this.load(ctx)) return null;
    const data = snapshot(await ctx.read(), ctx.device, site);
    if (!data || !ctx.current()) return null;
    const destination = possible(data, ctx.live(), site)[0];
    if (!destination) return null;
    const value: Attempt = { id: randomUUID(), site, country: destination, revision: data.revision, previous: data.own,
      startedAt: Date.now(), ruleId: null };
    this.offer = { key: this.key(ctx), value };
    return view(value, "offer");
  }

  async execute(ctx: SiteTrialContext, action: SiteTrialAction, id: string): Promise<DiagnosisSummary> {
    if (!ctx.sameSession()) return changed(ctx);
    const key = this.key(ctx);
    let trial = await this.load(ctx);
    if (action === "apply") {
      const offer = this.offer;
      this.offer = null;
      if (trial || !offer || offer.key !== key || offer.value.id !== id || !ctx.current()
        || Date.now() - offer.value.startedAt > 120_000) return changed(ctx);
      trial = offer.value;
      const fresh = snapshot(await ctx.read(), ctx.device, trial.site);
      if (!fresh || fresh.revision !== trial.revision || !ctx.current()
        || !possible(fresh, ctx.live(), trial.site).includes(trial.country)) return changed(ctx);
      await this.save(ctx, trial);
      if (!ctx.current()) { await this.storage.remove(key); return changed(ctx); }
      try {
        const saved = snapshot(await ctx.write(mutation(trial, ctx.device)), ctx.device, trial.site);
        if (!saved || saved.revision !== trial.revision + 1 || !saved.own ||
          !changedByUs(saved, { ...trial, ruleId: saved.own.id })) {
          await this.storage.remove(key);
          return changed(ctx);
        }
        trial.ruleId = saved.own.id;
        await this.save(ctx, trial);
      } catch {
        return pending(ctx, trial);
      }
    }
    if (!trial || trial.id !== id || !ctx.sameSession()) return changed(ctx);
    if (action === "keep") {
      await this.storage.remove(key);
      return result(ctx, "SITE_RULE_KEPT", "Оставили текущие настройки.", "Kept your current settings.");
    }
    return this.verify(ctx, trial, action === "undo");
  }

  private async verify(ctx: SiteTrialContext, trial: Attempt, undo: boolean): Promise<DiagnosisSummary> {
    try {
      if (!trial.ruleId) {
        // Lost write receipt. A replay may only confirm a previous success:
        // with a higher revision the original compare-and-set cannot create a new rule.
        const data = snapshot(await ctx.read(), ctx.device, trial.site);
        if (!data || !ctx.sameSession()) return pending(ctx, trial);
        if (!data.own || data.revision !== trial.revision + 1 || !changedByUs(data, { ...trial, ruleId: data.own.id })) {
          await this.storage.remove(this.key(ctx));
          return changed(ctx);
        }
        const replay = snapshot(await ctx.write(mutation(trial, ctx.device)), ctx.device, trial.site);
        if (!replay || replay.own?.id !== data.own.id || replay.revision !== data.revision ||
          !changedByUs(replay, { ...trial, ruleId: data.own.id })) {
          await this.storage.remove(this.key(ctx));
          return changed(ctx);
        }
        trial.ruleId = data.own.id;
        await this.save(ctx, trial);
      }
      if (undo) return this.restore(ctx, trial, false);
      if (!ctx.current()) return this.restore(ctx, trial, true);
      await ctx.refresh();
      const until = Date.now() + 30_000;
      for (;;) {
        if (!ctx.current()) return this.restore(ctx, trial, true);
        const state = receipt(ctx.live(), trial);
        if (state === "failed") return this.restore(ctx, trial, true);
        if (state === "active") break;
        if (Date.now() >= until) return pending(ctx, trial);
        await sleep(500);
      }
      const status = await ctx.check(trial.site);
      if (!ctx.current() || receipt(ctx.live(), trial) !== "active" || status !== "available") return this.restore(ctx, trial, true);
      return result(ctx, "SITE_RULE_VERIFIED", "Правило применено. Сайт отвечает. Проверьте работу приложения.",
        "Rule applied. The site responded. Check the app too.", view(trial, "verified"));
    } catch { return trial.ruleId ? this.restore(ctx, trial, true) : pending(ctx, trial); }
  }

  private async restore(ctx: SiteTrialContext, trial: Attempt, failed: boolean): Promise<DiagnosisSummary> {
    if (!ctx.sameSession()) return changed(ctx);
    try {
      const latest = snapshot(await ctx.read(), ctx.device, trial.site);
      if (!latest || !ctx.sameSession()) return pending(ctx, trial);
      if (!changedByUs(latest, trial)) {
        await this.storage.remove(this.key(ctx));
        return changed(ctx);
      }
      const saved = snapshot(await ctx.write(mutation(trial, ctx.device, latest.revision)), ctx.device, trial.site);
      if (!saved || saved.revision !== latest.revision + 1 ||
        JSON.stringify(saved.own?.route) !== JSON.stringify(trial.previous?.route)
        || JSON.stringify(saved.own?.fallback) !== JSON.stringify(trial.previous?.fallback)) return pending(ctx, trial);
      await this.storage.remove(this.key(ctx));
      if (ctx.sameSession() && ctx.live()) await ctx.refresh().catch(() => {});
      return result(ctx, "SITE_RULE_RESTORED",
        (failed ? "Проверка не прошла. " : "") + "В аккаунте восстановлено прежнее правило. Дождитесь синхронизации.",
        (failed ? "The check failed. " : "") + "Previous rule restored in your account. Wait for sync.");
    } catch { return pending(ctx, trial); }
  }
}
