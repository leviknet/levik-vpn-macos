import { ltePersonalRoute } from "../../desktop-core/main/vpn/ltePersonal";
import { applyRemoteTlsFragment } from "../../desktop-core/main/vpn/transportPolicy";
import { BUILTIN_XHTTP_MUX_HOST, withXhttpMux } from "../../desktop-core/main/vpn/xhttpMux";
import { EXTERNAL_AUTO_ID } from "../../shared/externalPool";
import { compiledServiceRoutes, withServiceRoutes } from "./serviceRoutes";
import type { AppSettings, TunnelServer } from "../../shared/contracts";
import type { PreparedTunnelProfile } from "./tunnelProfile";
import { XRAY_STATS_ENDPOINT } from "./xrayStats";

const LOCAL_CIDRS = [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
  "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/4", "255.255.255.255/32",
  "::1/128", "fc00::/7", "fe80::/10", "ff00::/8",
];

// The native macOS helper owns utun allocation and validates system routes.
// Xray expands /0 into Darwin protected routes, preserving the physical
// interface's default route for sockets bound with IP_BOUND_IF.
const FULL_TUN_ROUTES = ["0.0.0.0/0", "::/0"];

const RUSSIAN_GEOSITES = ["geosite:category-ru"];
const RUSSIAN_IPS = ["geoip:ru"];
// The macOS helper accepts at most 10,000 entries in each JSON array.
const MAX_IPS_PER_RULE = 10_000;
const BLOCKED_DOMAINS = [
  "domain:instagram.com", "domain:cdninstagram.com", "domain:facebook.com", "domain:fbcdn.net",
  "domain:x.com", "domain:twitter.com", "domain:twimg.com", "domain:openai.com", "domain:chatgpt.com",
  "domain:oaistatic.com", "domain:oaiusercontent.com", "domain:claude.ai", "domain:anthropic.com",
  "domain:notion.so", "domain:notion.site", "domain:discord.com", "domain:discordapp.com",
  "domain:discord.gg", "domain:discord.media", "domain:discordapp.net", "domain:discordcdn.com",
  "geosite:discord", "domain:canva.com", "domain:linkedin.com", "domain:licdn.com",
  "domain:spotify.com", "domain:rutracker.org", "domain:flibusta.is", "domain:meduza.io",
  "domain:bbc.com", "domain:dw.com", "domain:svoboda.org", "domain:rferl.org",
  "domain:zona.media", "domain:theins.ru", "domain:novayagazeta.eu", "domain:holod.media",
  "domain:vpngenerator.org", "domain:ntc.party",
];
// Public resolvers that authenticate their DoH service by hostname.
const DOH_HOSTS: Readonly<Record<string, string>> = {
  "8.8.8.8": "dns.google", "8.8.4.4": "dns.google",
  "9.9.9.9": "dns.quad9.net", "149.112.112.112": "dns.quad9.net",
  "94.140.14.14": "dns.adguard-dns.com", "94.140.15.15": "dns.adguard-dns.com",
  "94.140.14.140": "unfiltered.adguard-dns.com", "94.140.14.141": "unfiltered.adguard-dns.com",
  "94.140.14.15": "family.adguard-dns.com", "94.140.15.16": "family.adguard-dns.com",
};

export function buildXrayConfig(
  profile: PreparedTunnelProfile,
  server: TunnelServer,
  settings: AppSettings,
  russianCidrs: readonly string[] = RUSSIAN_IPS,
  xhttpMuxHosts: readonly string[] = [],
  fragmentSniHosts: readonly string[] = [],
): Record<string, unknown> {
  const muxHosts = new Set([BUILTIN_XHTTP_MUX_HOST, ...xhttpMuxHosts]);
  if (server.id === EXTERNAL_AUTO_ID) throw new Error("Сначала проверьте безлимитные серверы");
  profile = { ...profile, servers: profile.servers.filter((item) => item.id !== EXTERNAL_AUTO_ID) };
  const sidecar = server.tuic || server.trustTunnel;
  const antiDpiOutbound = sidecar ? server.outbound : withAntiDpi(server, settings);
  const selectedOutbound = sidecar ? tuicLocalOutbound(server.tag) : withXhttpMux(antiDpiOutbound, muxHosts);
  const directDomains = [...profile.directDomains];
  const proxyDomains = [...profile.proxyDomains];
  if (settings.routingMode === "blockedOnly") proxyDomains.push(...BLOCKED_DOMAINS);

  const lte = ltePersonalRoute(profile.ltePersonal, server, profile.servers,
    settings.splitTunnelMode === "only" ? settings.splitTunnelProcesses : undefined);
  const includedAppRule: Record<string, unknown> | undefined = settings.splitTunnelMode === "only" && settings.splitTunnelProcesses.length
    ? { type: "field", process: settings.splitTunnelProcesses, outboundTag: server.tag } : undefined;

  const rules: Record<string, unknown>[] = [
    { type: "field", inboundTag: ["levik-tun-in"], port: "53", outboundTag: "levik-dns-out" },
    { type: "field", inboundTag: ["levik-dns"], outboundTag: server.tag },
    { type: "field", ip: LOCAL_CIDRS, outboundTag: "levik-direct" },
    ...(settings.splitTunnelMode === "bypass" && settings.splitTunnelProcesses.length
      ? [{ type: "field", process: settings.splitTunnelProcesses, outboundTag: "levik-direct" }]
      : []),
    ...lte.rules,
    ...(includedAppRule ? [includedAppRule] : []),
    ...(proxyDomains.length ? [{ type: "field", domain: unique(proxyDomains), outboundTag: server.tag }] : []),
    ...(profile.directCidrs.length ? [{ type: "field", ip: profile.directCidrs, outboundTag: "levik-direct" }] : []),
    ...(directDomains.length ? [{ type: "field", domain: unique(directDomains), outboundTag: "levik-direct" }] : []),
  ];
  if (settings.routingMode === "bypassRu") {
    rules.push({ type: "field", domain: RUSSIAN_GEOSITES, outboundTag: "levik-direct" });
    for (let start = 0; start < russianCidrs.length; start += MAX_IPS_PER_RULE) {
      rules.push({ type: "field", ip: russianCidrs.slice(start, start + MAX_IPS_PER_RULE), outboundTag: "levik-direct" });
    }
  }
  if (settings.routingMode === "blockedOnly" || settings.splitTunnelMode === "only") {
    rules.push({ type: "field", network: "tcp,udp", outboundTag: "levik-direct" });
  }

  const dohHost = settings.useDoh ? DOH_HOSTS[settings.dnsServer] : undefined;
  const dnsServers = settings.useDoh
    ? [`https://${dohHost ?? settings.dnsServer}/dns-query`]
    : [settings.dnsServer];
  if (settings.useDoh && settings.dnsServer === "1.1.1.1") dnsServers.push("https://1.0.0.1/dns-query");
  const config = withServiceRoutes({
    log: { loglevel: "warning" },
    api: { tag: "levik-api", listen: XRAY_STATS_ENDPOINT, services: ["StatsService"] },
    dns: {
      tag: "levik-dns",
      ...(dohHost ? { hosts: { [dohHost]: settings.dnsServer } } : {}),
      servers: dnsServers,
      queryStrategy: "UseIP",
    },
    inbounds: [tunInbound(settings.dnsServer)],
    outbounds: [
      selectedOutbound,
      ...lte.outbounds,
      // Answer unsupported records immediately; dropping HTTPS/SVCB queries
      // makes browsers wait for DNS timeouts before opening a connection.
      { tag: "levik-dns-out", protocol: "dns", settings: {} },
      { tag: "levik-direct", protocol: "freedom", settings: { domainStrategy: "UseIP" } },
      ...(settings.antiDpiEnabled && antiDpiOutbound !== server.outbound ? [{
        tag: "levik-fragment",
        protocol: "freedom",
        settings: {
          domainStrategy: "AsIs",
          fragment: {
            packets: settings.antiDpiPackets,
            length: settings.antiDpiLength,
            interval: settings.antiDpiInterval,
          },
        },
      }] : []),
      { tag: "levik-block", protocol: "blackhole", settings: {} },
    ],
    routing: { domainStrategy: "IPIfNonMatch", domainMatcher: "hybrid", rules },
    policy: { system: { statsInboundDownlink: true, statsInboundUplink: true, statsOutboundDownlink: true, statsOutboundUplink: true } },
    stats: {},
  }, { policy: profile.serviceRoutes, selected: server, servers: profile.servers,
    automaticServer: settings.automaticServer,
    applicationFilterUnsupported: settings.splitTunnelMode !== "off" && settings.splitTunnelProcesses.length > 0,
    ...(settings.splitTunnelMode === "only" ? { onlyProcesses: settings.splitTunnelProcesses, insertionIndex: includedAppRule ? rules.indexOf(includedAppRule) : rules.length } : {}), bootstrapEndpoints: false, directTag: "levik-direct",
    prepareOutbound: (candidate) => withXhttpMux(withAntiDpi(candidate, settings), muxHosts) });
  if (!settings.antiDpiEnabled) {
    applyRemoteTlsFragment(config, fragmentSniHosts, [server.tag, ...(compiledServiceRoutes(config)?.probes.map(({ tag }) => tag) ?? [])]);
  }
  return config;
}

/**
 * Xray reaches a TUIC server through a loopback VLESS hop to the bundled
 * sing-box. VLESS carries UDP inside the TCP stream: Xray binds its UDP
 * sockets to the physical interface, so a SOCKS5 UDP relay on loopback would
 * drop DNS and QUIC. Port and user id are generated per session by the
 * privileged helper, which rewrites this placeholder before Xray starts.
 */
export function tuicLocalOutbound(tag: string): Record<string, unknown> {
  return {
    tag,
    protocol: "vless",
    settings: { vnext: [{ address: "127.0.0.1", port: TUIC_PLACEHOLDER_PORT, users: [{ id: TUIC_PLACEHOLDER_ID, encryption: "none" }] }] },
  };
}

export const TUIC_PLACEHOLDER_PORT = 1;
export const TUIC_PLACEHOLDER_ID = "00000000-0000-4000-8000-000000000000";

function withAntiDpi(server: TunnelServer, settings: AppSettings): Record<string, unknown> {
  if (!settings.antiDpiEnabled || server.outbound.protocol === "hysteria") return server.outbound;
  const outbound = structuredClone(server.outbound);
  const existingStream = isRecord(outbound.streamSettings) ? outbound.streamSettings : {};
  const existingSockopt = isRecord(existingStream.sockopt) ? existingStream.sockopt : {};
  outbound.streamSettings = {
    ...existingStream,
    sockopt: { ...existingSockopt, dialerProxy: "levik-fragment" },
  };
  return outbound;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function buildLockdownConfig(settings: AppSettings): Record<string, unknown> {
  return {
    log: { loglevel: "warning" },
    dns: { servers: [settings.dnsServer], queryStrategy: "UseIP" },
    inbounds: [tunInbound(settings.dnsServer)],
    outbounds: [
      { tag: "levik-direct", protocol: "freedom", settings: { domainStrategy: "UseIP" } },
      { tag: "levik-block", protocol: "blackhole", settings: {} },
    ],
    routing: {
      domainStrategy: "IPIfNonMatch",
      rules: [
        { type: "field", ip: LOCAL_CIDRS, outboundTag: "levik-direct" },
        { type: "field", network: "tcp,udp", outboundTag: "levik-block" },
      ],
    },
  };
}

export function tunInbound(dnsServer: string): Record<string, unknown> {
  return {
    tag: "levik-tun-in",
    protocol: "tun",
    settings: {
      name: "utun30",
      desc: "Levik VPN",
      mtu: 1500,
      gateway: ["10.89.0.1/30", "fdfe:89::1/126"],
      dns: [dnsServer],
      autoSystemRoutingTable: FULL_TUN_ROUTES,
      autoOutboundsInterface: "auto",
    },
    sniffing: { enabled: true, destOverride: ["http", "tls", "quic"], routeOnly: true },
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
