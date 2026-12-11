import { describe, expect, it } from "vitest";
import { SiteTrial, type RuleWrite, type SiteTrialContext } from "../src/desktop-core/main/platform/siteTrial";
import { subscriptionLabel } from "../src/desktop-core/renderer/access";
import type { ServiceRouteExit, ServiceRoutePolicy } from "../src/desktop-core/shared/serviceRoutes";

const device = "this-computer-123";
const id = "62c5a92a-bab6-4263-a6c1-ec4e2eb22546";
const exit: ServiceRouteExit = { countryCode: "DE", state: "enabled", role: "ordinary", name: "Berlin", exitId: "de", endpoints: [] };
const direct = {
  subject: { kind: "service", id: "youtube" }, scope: { kind: "devices", deviceIds: [device] },
  route: { kind: "direct" }, fallback: { kind: "main" }, includeSu: false,
} as const;

function fixture(options: { prior?: boolean; fail?: boolean; lost?: boolean } = {}) {
  const values = new Map<string, Buffer>();
  const trial = new SiteTrial({
    async get(key) { const data = values.get(key); return data ? Buffer.from(data) : null; },
    async put(key, data) { values.set(key, Buffer.from(data)); },
    async remove(key) { values.delete(key); },
  });
  const writes: RuleWrite[] = [];
  let revision = 5;
  let rules: unknown[] = options.prior ? [{ id, ...direct }] : [];
  const snapshot = () => ({
    ok: true, registryAvailable: true, revision, rules, exits: [exit],
    devices: [{ current: true, id: device, state: "applied" }], catalog: [{ id: "youtube", domains: ["youtube.com"] }],
  });
  const ctx: SiteTrialContext = {
    token: "fixture", device, locale: "ru", current: () => true, sameSession: () => true,
    read: async () => snapshot(),
    write: async (change) => {
      const replay = writes.some((item) => item.idempotencyKey === change.idempotencyKey);
      writes.push(change);
      if (replay) return snapshot();
      if (change.expectedRevision !== revision) throw new Error("conflict");
      revision++;
      rules = change.op === "reset" ? [] : [{ ...change.rule, id }];
      if (writes.length === 1 && options.lost) throw new Error("no reply");
      return snapshot();
    },
    refresh: async () => {},
    live: () => {
      const policy: ServiceRoutePolicy = {
        version: 1, revision, fingerprint: String(revision), exits: [exit],
        rules: revision !== 6 ? [] : [{ id, label: "YouTube", domains: ["domain:youtube.com"], source: "service",
          route: { kind: "country", countryCode: "DE" }, fallback: { kind: "block" } }],
      };
      return { country: "FR", policy, status: { revision, fingerprint: policy.fingerprint, state: "applied",
        routes: [{ id, state: "active", exitId: exit.exitId }] } };
    },
    check: async () => options.fail ? "failed" : "available",
  };
  return { ctx, trial, writes, edit() { revision++; rules = [{ ...direct, id }]; } };
}

describe("single-device site trial", () => {
  it("writes only on confirmation and supports undo after verification", async () => {
    const { ctx, trial, writes } = fixture();
    const offer = await trial.propose(ctx, "youtube");
    expect(writes).toHaveLength(0);
    if (!offer) throw new Error("missing offer");
    expect((await trial.execute(ctx, "apply", offer.id)).verdict).toBe("SITE_RULE_VERIFIED");
    expect(writes[0]).toMatchObject({ op: "upsert", expectedRevision: 5, rule: {
      scope: { kind: "devices", deviceIds: [device] }, route: { countryCode: "DE" }, fallback: { kind: "block" },
    } });
    expect((await trial.execute(ctx, "undo", offer.id)).verdict).toBe("SITE_RULE_RESTORED");
    expect(writes[1]).toMatchObject({ op: "reset", deviceIds: [device], expectedRevision: 6 });
    expect(await trial.resume(ctx)).toBeNull();
  });

  it("restores the previous route and fallback when the site still fails", async () => {
    const { ctx, trial, writes } = fixture({ fail: true, prior: true });
    const offer = await trial.propose(ctx, "youtube");
    if (!offer) throw new Error("missing offer");
    expect((await trial.execute(ctx, "apply", offer.id)).verdict).toBe("SITE_RULE_RESTORED");
    expect(writes[1]).toMatchObject({ op: "upsert", rule: direct });
  });

  it("preserves later changes and rejects outdated offers", async () => {
    for (const apply of [true, false]) {
      const { ctx, trial, writes, edit } = fixture();
      const offer = await trial.propose(ctx, "youtube");
      if (!offer) throw new Error("missing offer");
      if (apply) await trial.execute(ctx, "apply", offer.id);
      edit();
      expect((await trial.execute(ctx, apply ? "undo" : "apply", offer.id)).verdict).toBe("SITE_RULE_CHANGED");
      expect(writes).toHaveLength(apply ? 1 : 0);
    }
  });

  it("recovers a lost reply using the same operation before undo", async () => {
    const { ctx, trial, writes } = fixture({ lost: true });
    const offer = await trial.propose(ctx, "youtube");
    if (!offer) throw new Error("missing offer");
    expect((await trial.execute(ctx, "apply", offer.id)).verdict).toBe("SITE_RULE_PENDING");
    expect(await trial.resume({ ...ctx, token: "different" })).toBeNull();
    expect((await trial.execute(ctx, "undo", offer.id)).verdict).toBe("SITE_RULE_RESTORED");
    expect(writes[1]).toEqual(writes[0]);
    expect(writes[2]?.op).toBe("reset");
  });

  it("distinguishes partial access from expired subscriptions", () => {
    expect(subscriptionLabel({ status: "active", tariffId: "multi", lteStatus: "limited" }, "ru")).toContain("Обычный VPN");
    expect(subscriptionLabel({ status: "expired", lteStatus: "limited" }, "en")).toBe("Expired");
  });
});
