import { createHash } from "node:crypto";
import type { DesktopUpdateChannel } from "../../desktop-core/shared/contracts";
import type { DesktopLocale } from "../../desktop-core/shared/locale";
import { nativeMessages } from "../../desktop-core/shared/nativeLocale";
import { serviceEndpoints } from "../platform/serviceEndpoints";

const PLATFORM = "macos";
const VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
const API_RESPONSE_LIMIT = 64 * 1024;

export interface ManagedRelease {
  version: string;
  feedPath: string;
  required: boolean;
  title: string | null;
  notes: string | null;
}

type ReleaseDecision = { configured: false } | { configured: true; update: ManagedRelease | null };

/** Independent, pseudonymous rollout bucket, stable across sign-out. */
export function releaseInstallId(deviceId: string): string {
  return createHash("sha256").update("levik-desktop-release:v1:").update(deviceId).digest("hex");
}

export async function releaseDecision(installed: string, installId: string | undefined, locale: DesktopLocale = "ru", channel: DesktopUpdateChannel = "stable"): Promise<ReleaseDecision> {
  if (!installId || !VERSION.test(installed)) throw new Error(nativeMessages(locale).update.checkFailed);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_500);
  try {
    return await Promise.any(serviceEndpoints().apiOrigins.map(async (origin) => {
      const url = new URL("/api/desktop/v1/update", origin);
      url.search = new URLSearchParams({ platform: PLATFORM, channel, version: installed }).toString();
      const response = await fetch(url, {
        credentials: "omit", redirect: "error", cache: "no-store", signal: controller.signal,
        headers: { Accept: "application/json", "X-Levik-Update-Id": installId },
      });
      if (!response.ok || !response.headers.get("content-type")?.toLowerCase().includes("application/json")
          || Number(response.headers.get("content-length") ?? "0") > API_RESPONSE_LIMIT) throw new Error("Invalid response");
      const raw = await response.text();
      if (Buffer.byteLength(raw) > API_RESPONSE_LIMIT) throw new Error("Invalid response");
      const decision = parseDecision(JSON.parse(raw), installed, locale, channel);
      if (!decision) throw new Error("Invalid release policy");
      return decision;
    }));
  } catch {
    throw new Error(nativeMessages(locale).update.policyUnavailable);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function parseDecision(value: unknown, installed: string, locale: DesktopLocale, channel: DesktopUpdateChannel): ReleaseDecision | null {
  if (!record(value) || value.ok !== true) return null;
  if (value.configured === false && value.update === null) return { configured: false };
  if (value.configured !== true) return null;
  const update = value.update;
  if (update === null) return { configured: true, update: null };
  if (!record(update) || typeof update.version !== "string" || !VERSION.test(update.version)
      || typeof update.forceUpdate !== "boolean" || update.feedPath !== `/downloads/${PLATFORM}/${channel}/v${update.version}`) return null;
  const minimum = update.minSupportedVersion;
  if (minimum !== null && minimum !== undefined && (typeof minimum !== "string" || !VERSION.test(minimum))) return null;
  return { configured: true, update: {
    version: update.version,
    feedPath: update.feedPath,
    required: update.forceUpdate || typeof minimum === "string" && belowVersion(installed, minimum),
    title: (locale === "en" ? boundedText(update.titleEn, 256) : null) ?? boundedText(update.titleRu, 256),
    notes: (locale === "en" ? boundedText(update.changelogEn, 4_096) : null) ?? boundedText(update.changelogRu, 4_096),
  } };
}

function belowVersion(installed: string, required: string): boolean {
  const have = installed.split(".").map(Number);
  const want = required.split(".").map(Number);
  for (let index = 0; index < have.length; index++) {
    if (have[index] !== want[index]) return have[index]! < want[index]!;
  }
  return false;
}

function boundedText(value: unknown, limit: number): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, limit) : null;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
