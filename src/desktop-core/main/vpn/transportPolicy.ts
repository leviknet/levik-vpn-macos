export const TLS_FRAGMENT_PRESET = Object.freeze({ packets: "tlshello", length: "100-200", interval: "10-20" });
const FRAGMENT_TAG = "levik-fragment";
const SNI_HOST = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const TCP_TRANSPORTS = new Set(["tcp", "raw", "ws", "http", "h2", "grpc", "xhttp", "splithttp", "httpupgrade"]);
const XRAY_PROTOCOLS = new Set(["vless", "vmess", "trojan", "shadowsocks"]);

function sniHost(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 253) return null;
  const name = value.trim();
  if (/[^A-Za-z0-9.-]/.test(name)) return null;
  const normalized = name.toLowerCase();
  return SNI_HOST.test(normalized) ? normalized : null;
}

export function parseTransportSniHosts(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 32) return [];
  return [...new Set(value.flatMap((host) => sniHost(host) ?? []))];
}

function hasNonTcpTransport(stream: Record<string, unknown>): boolean {
  if (stream.network !== undefined && (typeof stream.network !== "string" || !TCP_TRANSPORTS.has(stream.network))) return true;
  const tls = stream.tlsSettings;
  return record(tls) && Array.isArray(tls.alpn)
    && tls.alpn.some((item) => typeof item === "string" && /^h3(?:-|$)/i.test(item));
}

/** Match only the existing explicit SNI in an Xray TLS or REALITY stream. */
export function transportSniMatches(outbound: Record<string, unknown>, hosts: readonly string[]): boolean {
  if (!hosts.length || typeof outbound.protocol !== "string" || !XRAY_PROTOCOLS.has(outbound.protocol)) return false;
  const stream = outbound.streamSettings;
  if (!record(stream) || hasNonTcpTransport(stream)) return false;
  for (const transport of [stream.xhttpSettings, stream.splithttpSettings]) {
    if (record(transport) && record(transport.downloadSettings) && hasNonTcpTransport(transport.downloadSettings)) return false;
  }
  const security = stream.security === "tls" ? stream.tlsSettings
    : stream.security === "reality" ? stream.realitySettings : null;
  const name = record(security) ? sniHost(security.serverName) : null;
  return name !== null && hosts.includes(name);
}

export function usesRemoteTlsFragment(outbound: Record<string, unknown>, hosts: readonly string[], manualFragmentEnabled: boolean): boolean {
  if (manualFragmentEnabled || record(outbound.proxySettings) || !transportSniMatches(outbound, hosts)) return false;
  const stream = outbound.streamSettings;
  const sockopt = record(stream) ? stream.sockopt : null;
  return !record(sockopt) || sockopt.dialerProxy === undefined || sockopt.dialerProxy === "";
}

/** Only ordinary selected and service candidate export tags are supplied by the builder. */
export function applyRemoteTlsFragment(config: Record<string, unknown>, hosts: readonly string[], tags: readonly string[]): void {
  if (!hosts.length || !Array.isArray(config.outbounds)) return;
  const outbounds = config.outbounds;
  if (outbounds.some((outbound) => record(outbound) && outbound.tag === FRAGMENT_TAG)) return;
  let applied = false;
  const prepared = outbounds.map((outbound: unknown) => {
    if (!record(outbound) || typeof outbound.tag !== "string" || !tags.includes(outbound.tag)
      || !usesRemoteTlsFragment(outbound, hosts, false)) return outbound;
    const stream = record(outbound.streamSettings) ? outbound.streamSettings : {};
    const sockopt = record(stream.sockopt) ? stream.sockopt : {};
    applied = true;
    return { ...outbound, streamSettings: { ...stream, sockopt: { ...sockopt, dialerProxy: FRAGMENT_TAG } } };
  });
  if (applied) config.outbounds = [...prepared, {
    tag: FRAGMENT_TAG,
    protocol: "freedom",
    settings: { domainStrategy: "AsIs", fragment: { ...TLS_FRAGMENT_PRESET } },
  }];
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
