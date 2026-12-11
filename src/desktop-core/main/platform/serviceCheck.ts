import { lookup } from "node:dns/promises";
import { request } from "node:https";
import type { DesktopLocale } from "../../shared/locale";
import type { DiagnosisSummary } from "../../shared/contracts";
import type { ServiceRoutePolicy, ServiceRouteStatus } from "../../shared/serviceRoutes";
import { CHECK_SITES, publicHostname, type SiteRequest, type SiteStatus } from "../../shared/serviceCheck";
import type { DiagnoseReport } from "./diagnosis";

export function statusOfPage(status: number): SiteStatus {
  return status >= 200 && status < 400 ? "available" : status >= 400 && status < 600 ? "limited" : "unknown";
}

/** One local HTTPS check. Only the original host, with a pinned public address and no redirects. */
export async function checkSite(
  site: SiteRequest, isPublic: (address: string) => boolean, viaSystem: (url: string, init: RequestInit) => Promise<Response>, timeout = 5_000,
): Promise<SiteStatus> {
  const host = site.site === "custom" ? publicHostname(site.host) : CHECK_SITES[site.site].host;
  if (!host) return "unknown";
  const signal = AbortSignal.timeout(timeout);
  try {
    if (site.site !== "custom") {
      const response = await viaSystem("https://" + host + "/", {
        method: "HEAD", credentials: "omit", cache: "no-store", redirect: "manual", signal,
      });
      await response.body?.cancel().catch(() => undefined);
      return statusOfPage(response.status);
    }
    const addresses = await Promise.race([
      lookup(host, { all: true }),
      new Promise<null>((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true })),
    ]);
    if (!addresses?.length) return "failed";
    const address = addresses.find((item) => item.family === 4) ?? addresses[0];
    if (!address || !addresses.every((entry) => isPublic(entry.address))) return "unknown";
    return await new Promise<SiteStatus>((resolve) => {
      const probe = request({ hostname: address.address, servername: host, headers: { Host: host },
        method: "HEAD", agent: false, signal }, (response) => {
        resolve(statusOfPage(response.statusCode ?? 0));
        response.destroy();
      });
      probe.on("error", () => resolve("failed"));
      probe.end();
    });
  } catch {
    return "failed";
  }
}

export function serviceResult(site: SiteRequest, status: SiteStatus, report: DiagnoseReport | null,
  networkOk: boolean, locale: DesktopLocale): DiagnosisSummary {
  const en = locale === "en";
  // A custom hostname remains local, even in a support note.
  const label = site.site === "custom" ? (en ? "Website" : "Сайт") : CHECK_SITES[site.site].name;
  const outage = site.site !== "custom" && report?.services.some((entry) =>
    (entry.slug === site.site || (site.site === "openai" && entry.slug === "chatgpt")) && entry.state === "outage");
  const kind = status === "failed" && outage ? "outage" : status;
  const text = {
    available: en ? "The site responded. Open the app and check again." : "Сайт отвечает. Откройте приложение и проверьте ещё раз.",
    limited: en ? "The site responded but declined the check. Open it in your browser." : "Сайт ответил, но отклонил проверку. Откройте его в браузере.",
    failed: networkOk
      ? en ? "No response. Other sites are reachable. Check this device’s rules." : "Нет ответа. Другие сайты доступны. Проверьте правила для этого компьютера."
      : en ? "No response. Check your internet connection first." : "Нет ответа. Сначала проверьте подключение к интернету.",
    unknown: en ? "Could not check this site." : "Не удалось проверить этот сайт.",
    outage: en ? "Levik monitoring reports a wider service outage. Try again later." : "Мониторинг Levik показывает массовый сбой сервиса. Попробуйте позже.",
  }[kind];
  return { verdict: "SITE_" + kind.toUpperCase(), text: label + " · " + text, action: null, actionLabel: null };
}

/** Describe only a confirmed running policy. Never execute server-generated RE2 masks in JS. */
export function routeExplanation(site: SiteRequest, policy: ServiceRoutePolicy | undefined,
  status: ServiceRouteStatus | null | undefined, connected: boolean, split: boolean, locale: DesktopLocale): string {
  const host = site.site === "custom" ? site.host : CHECK_SITES[site.site].host;
  const t = (ru: string, en: string) => locale === "en" ? en : ru;
  if (!connected) return t("VPN выключен.", "VPN is off.");
  const suffix = split ? t(" Учитывайте исключения приложений.", " Check the app exclusions too.") : "";
  if (!policy || !status || status.state !== "applied" || policy.revision !== status.revision || policy.fingerprint !== status.fingerprint) {
    return t("Применение правила не подтверждено. Проверьте режим VPN.", "Rule unconfirmed. Check the VPN mode.") + suffix;
  }
  for (const rule of policy.rules) {
    if (rule.domains.some((domain) => domain.startsWith("regexp:"))) break;
    if (!rule.domains.some((domain) => domain === "full:" + host || domain.startsWith("domain:") &&
      (host === domain.slice(7) || host.endsWith("." + domain.slice(7))))) continue;
    const target = status.routes.find((route) => route.id === rule.id);
    if (!target || target.state === "unavailable" || target.state === "blocked") {
      return t("Маршрут сейчас недоступен.", "Route unavailable.") + suffix;
    }
    const route = target.state === "fallback" ? rule.fallback : rule.route;
    const exit = policy.exits.find((item) => item.exitId === target.exitId);
    const destination = exit?.countryCode || (route.kind === "direct" ? t("напрямую", "direct")
      : route.kind === "main" || route.kind === "default" ? t("общий режим", "main route") : t("не определён", "unknown"));
    return (target.state === "fallback" ? t("Резервный маршрут", "Fallback route") : t("Маршрут", "Route")) + " · " + destination + suffix;
  }
  return t("Уточните маршрут в правилах этого компьютера.", "Review this computer’s routing rules.") + suffix;
}
