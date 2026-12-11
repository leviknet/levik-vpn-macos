export const CHECK_SITES = {
  youtube: { name: "YouTube", host: "www.youtube.com" },
  telegram: { name: "Telegram", host: "telegram.org" },
  instagram: { name: "Instagram", host: "www.instagram.com" },
  discord: { name: "Discord", host: "discord.com" },
  openai: { name: "ChatGPT", host: "chatgpt.com" },
} as const;
export type KnownSite = keyof typeof CHECK_SITES;
export type CheckSite = KnownSite | "custom";
export type SiteRequest = { site: KnownSite } | { site: "custom"; host: string };
export type SiteStatus = "available" | "limited" | "failed" | "unknown";
export type SiteTrialAction = "apply" | "undo" | "keep" | "verify";
export interface SiteTrialView {
  id: string;
  site: KnownSite;
  country: string;
  state: "offer" | "verified" | "pending";
}

export function isTrialAction(action: unknown): action is SiteTrialAction {
  return action === "apply" || action === "undo" || action === "keep" || action === "verify";
}

export function isKnownSite(value: unknown): value is KnownSite {
  return typeof value === "string" && Object.hasOwn(CHECK_SITES, value);
}

/** No ports, paths, local namespaces, credentials or numeric addresses. */
export function publicHostname(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 253 || !/^[a-zA-Z0-9.-]+$/.test(value)) return null;
  const host = value.toLowerCase();
  if (!host.includes(".") || !/\.[a-z]{2,63}$/.test(host)
    || /(?:^|\.)(?:localhost|local|intranet|internal|localdomain|test|invalid|example|lan|home|arpa|onion)$/.test(host)
    || !host.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
  return host;
}

export function parseSiteRequest(value: unknown): SiteRequest | undefined {
  if (value === undefined) return undefined;
  if (value && typeof value === "object" && "site" in value) {
    if (isKnownSite(value.site)) return { site: value.site };
    if (value.site === "custom" && "host" in value) {
      const host = publicHostname(value.host);
      if (host) return { site: "custom", host };
    }
  }
  throw new Error("Invalid service check");
}
