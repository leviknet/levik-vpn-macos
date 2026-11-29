import type { PortableAppSettings } from "../../shared/contracts";
import { isCanonicalNodeList } from "./favoriteNodes";

/**
 * Settings that mean the same thing in every Levik VPN app, docs/app-platform.md.
 * Custom DNS, split tunnelling, theme and autostart stay on the device.
 * Public DNS presets and favourite nodes can travel with the account.
 */
const LOCAL_KEYS = [
  "routingMode",
  "automaticServer",
  "autoReconnect",
  "killSwitch",
  "useDoh",
  "antiDpiEnabled",
  "antiDpiPackets",
  "antiDpiLength",
  "antiDpiInterval",
  "favoriteNodes",
  "sharePresence",
] as const;

const DNS_PROVIDER_ADDRESSES = { cloudflare: "1.1.1.1", google: "8.8.8.8", adguard: "94.140.14.14" } as const;
type DnsProvider = keyof typeof DNS_PROVIDER_ADDRESSES;
export const SYNCED_KEYS = [...LOCAL_KEYS, "dnsProvider"] as const;
export type SyncedKey = (typeof SYNCED_KEYS)[number];
export type SyncedSettings = Partial<Pick<PortableAppSettings, (typeof LOCAL_KEYS)[number]>> & { dnsProvider?: DnsProvider };

export function dnsProviderFor(address: string): DnsProvider | undefined {
  switch (address) {
    case DNS_PROVIDER_ADDRESSES.cloudflare: return "cloudflare";
    case DNS_PROVIDER_ADDRESSES.google: return "google";
    case DNS_PROVIDER_ADDRESSES.adguard: return "adguard";
    default: return undefined;
  }
}

export interface SettingsDocument {
  settings: SyncedSettings;
  revision: number;
}

const ROUTING_MODES: ReadonlyArray<PortableAppSettings["routingMode"]> = ["global", "bypassRu", "blockedOnly"];
const PACKETS = /^(tlshello|[0-9]{1,3}(-[0-9]{1,3})?)?$/;
const RANGE = /^([0-9]{1,4}(-[0-9]{1,4})?)?$/;

/** Only values every app (and the server) accepts are shared. */
export function isPortable(key: SyncedKey, value: unknown): boolean {
  switch (key) {
    case "routingMode":
      return ROUTING_MODES.includes(value as PortableAppSettings["routingMode"]);
    case "antiDpiPackets":
      return typeof value === "string" && value.length <= 24 && PACKETS.test(value);
    case "antiDpiLength":
    case "antiDpiInterval":
      return typeof value === "string" && value.length <= 16 && RANGE.test(value);
    case "dnsProvider":
      return typeof value === "string" && Object.hasOwn(DNS_PROVIDER_ADDRESSES, value);
    case "favoriteNodes":
      return typeof value === "string" && isCanonicalNodeList(value);
    default:
      return typeof value === "boolean";
  }
}

export function portableSettings(settings: PortableAppSettings): SyncedSettings {
  const result: Record<string, unknown> = {};
  for (const key of LOCAL_KEYS) {
    if (isPortable(key, settings[key])) result[key] = settings[key];
  }
  const provider = dnsProviderFor(settings.dnsServer);
  if (provider) result.dnsProvider = provider;
  return result as SyncedSettings;
}

/**
 * The shared fields the user just changed. A field that had no shareable value
 * before (favourites before their first reconcile) is not an edit: the next
 * exchange joins it with the account.
 */
export function syncedChanges<T extends PortableAppSettings>(before: PortableAppSettings, after: T): SyncedSettings {
  const result: Record<string, unknown> = {};
  for (const key of LOCAL_KEYS) {
    if (before[key] !== after[key] && isPortable(key, before[key]) && isPortable(key, after[key])) result[key] = after[key];
  }
  const provider = dnsProviderFor(after.dnsServer);
  if (before.dnsServer !== after.dnsServer && provider) result.dnsProvider = provider;
  return result as SyncedSettings;
}

export function parseSettingsDocument(value: unknown): SettingsDocument | null {
  if (!isRecord(value) || value.ok !== true || !isRecord(value.settings)) return null;
  const revision = value.revision;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) return null;
  const settings: Record<string, unknown> = {};
  for (const key of SYNCED_KEYS) {
    if (isPortable(key, value.settings[key])) settings[key] = value.settings[key];
  }
  return { settings: settings as SyncedSettings, revision };
}

/**
 * What the account has that differs here. Fields with unsent local edits stay,
 * and so do local values other apps cannot express (they were never shared).
 */
export function remotePatch(local: PortableAppSettings, remote: SyncedSettings, pending: SyncedSettings): Partial<PortableAppSettings> {
  const patch: Record<string, unknown> = {};
  for (const key of LOCAL_KEYS) {
    const value = remote[key];
    if (value !== undefined && !(key in pending) && local[key] !== value && isPortable(key, local[key])) patch[key] = value;
  }
  const localProvider = dnsProviderFor(local.dnsServer);
  if (localProvider && remote.dnsProvider && pending.dnsProvider === undefined && remote.dnsProvider !== localProvider) {
    patch.dnsServer = DNS_PROVIDER_ADDRESSES[remote.dnsProvider];
  }
  return patch as Partial<PortableAppSettings>;
}

/** Pending edits that the server has not confirmed yet. */
export function withoutConfirmed(pending: SyncedSettings, sent: SyncedSettings): SyncedSettings {
  const result: Record<string, unknown> = {};
  for (const key of SYNCED_KEYS) {
    if (key in pending && pending[key] !== sent[key]) result[key] = pending[key];
  }
  return result as SyncedSettings;
}

export function parsePending(value: unknown): SyncedSettings {
  if (!isRecord(value)) return {};
  const result: Record<string, unknown> = {};
  for (const key of SYNCED_KEYS) {
    if (isPortable(key, value[key])) result[key] = value[key];
  }
  return result as SyncedSettings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
