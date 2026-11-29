export const BUILTIN_XHTTP_MUX_HOST = "leva.levikfartik.ru";

/** Only endpoints explicitly configured for XHTTP Mux, preserving profile-provided options. */
export function withXhttpMux(outbound: Record<string, unknown>, hosts: ReadonlySet<string>): Record<string, unknown> {
  if (!hosts.size || "mux" in outbound || outbound.protocol !== "vless") return outbound;
  const stream = outbound.streamSettings;
  if (!isRecord(stream) || typeof stream.network !== "string" ||
      !["xhttp", "splithttp"].includes(stream.network.toLowerCase())) return outbound;
  const settings = outbound.settings;
  if (!isRecord(settings) || !Array.isArray(settings.vnext) || !settings.vnext.length ||
      !settings.vnext.every((item: unknown) => isRecord(item) && typeof item.address === "string" &&
        hosts.has(item.address.toLowerCase()))) return outbound;
  return { ...outbound, mux: { enabled: true, concurrency: 1 } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
