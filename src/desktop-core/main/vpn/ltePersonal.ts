import type { PortableTunnelServer } from "../../shared/contracts";
import { extractServerEndpoint } from "./serverPinger";

type Server = PortableTunnelServer & { tag: string };
type Rule = { domains: string[]; personal: boolean };
export type LtePersonal = { entry: string; exit: string; rules: Rule[] };

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseLtePersonal(value: unknown): LtePersonal | undefined {
  if (value === undefined) return undefined;
  const host = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9][a-z0-9.-]{1,252}$/.test(s);
  function invalid(): never { throw new Error("Некорректный маршрут выделенного IP"); }
  if (!object(value) || !host(value.entry) || !host(value.exit) || value.entry === value.exit ||
      !Array.isArray(value.rules) || !value.rules.length || value.rules.length > 500) return invalid();
  const rules = value.rules.map((rule: unknown): Rule => {
    if (!object(rule) || typeof rule.personal !== "boolean" || !Array.isArray(rule.domains) ||
        !rule.domains.length || rule.domains.length > 500 || !rule.domains.every((d: unknown) =>
          typeof d === "string" && d.length <= 1024 && /^(?:domain:|full:|regexp:\^)/.test(d) && !/[\x00-\x1f]/.test(d))) return invalid();
    return { personal: rule.personal, domains: rule.domains };
  });
  if (!rules.some(rule => rule.personal)) return invalid();
  return { entry: value.entry, exit: value.exit, rules };
}

function matches(server: Server, host: string, port: number, security: string) {
  const endpoint = extractServerEndpoint(server.outbound);
  const stream = server.outbound.streamSettings;
  return !server.id.startsWith("external:") && server.outbound.protocol === "vless" &&
    endpoint?.host === host && endpoint.port === port && object(stream) && stream.network === "xhttp" && stream.security === security;
}

// A dedicated route is never an automatic candidate. Keep the primary outbound
// first, so an unavailable private exit cannot change the default route.
export function ltePersonalRoute(plan: LtePersonal | undefined, server: Server, servers: Server[], only?: string[]) {
  const rules: Record<string, unknown>[] = [];
  const outbounds: Record<string, unknown>[] = [];
  if (!plan || !matches(server, plan.entry, 443, "tls") || only?.length === 0) return { rules, outbounds };
  const peers = servers.filter(item => matches(item, plan.exit, 10443, "reality"));
  const peer = peers.length === 1 ? peers[0]?.outbound : undefined;
  const stream = peer?.streamSettings;
  const http = object(stream) && object(stream.xhttpSettings) ? stream.xhttpSettings : {};
  const tag = "levik-lte-personal";
  if (peer && object(stream) && !peer.proxySettings && !http.downloadSettings &&
      !(object(http.extra) && http.extra.downloadSettings)) {
    outbounds.push({ ...peer, tag, streamSettings: { ...stream, sockopt: { dialerProxy: server.tag } } });
  }
  for (const rule of plan.rules) {
    const base = { type: "field", domain: rule.domains, ...(only ? { process: only } : {}) };
    if (rule.personal) rules.push({ ...base, network: "udp", outboundTag: "levik-block" });
    rules.push({ ...base, outboundTag: rule.personal ? (outbounds.length ? tag : "levik-block") : server.tag });
  }
  return { rules, outbounds };
}
