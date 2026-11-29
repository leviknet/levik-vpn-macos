import { describe, expect, it } from "vitest";
import { mergeFetched, parseRemoteConfig, currentSniTransportHints } from "../src/main/platform/remoteConfig";
import { applyRemoteTlsFragment, transportSniMatches, usesRemoteTlsFragment, TLS_FRAGMENT_PRESET } from "../src/desktop-core/main/vpn/transportPolicy";
import { rankSmart, type SmartCandidate } from "../src/main/vpn/smartAuto";
import { buildRouteProbeConfig, type RouteMeasurement } from "../src/main/vpn/routeProbe";

const sni = "front.example";
const now = 100_000;

function outbound(tag: string, serverName: string, stream: Record<string, unknown> = {}): Record<string, unknown> {
  return { tag, protocol: "vless", settings: { vnext: [{ address: "192.0.2.50", port: 443 }] },
    streamSettings: { security: "tls", tlsSettings: { serverName, allowInsecure: false }, network: "tcp", sockopt: { domainStrategy: "UseIPv4" }, ...stream } };
}

describe("Remote SNI transport policy", () => {
  it("normalizes exact DNS names and bounds each list without accepting wildcard, URLs, IP or host:port", () => {
    const response = { ok: true, transport: {
      fragmentSniHosts: [" FRONT.Example ", sni, "*.example.org", "http://example.org", "127.0.0.1", "::1", "edge.example:443", "x_.org", "example.org.", "Known.example"],
      preferredSniHosts: Array.from({ length: 33 }, (_, index) => `host-${index}.example`),
      xhttpMuxHosts: ["mux.example"],
    } };
    const config = parseRemoteConfig(response)!;
    expect(config.fragmentSniHosts).toEqual([sni]);
    expect(config.preferredSniHosts).toBeUndefined();
    expect(config.xhttpMuxHosts).toEqual(["mux.example"]);
    const stored = mergeFetched(null, { response, config }, now, false);
    expect(currentSniTransportHints(stored, now)).toEqual({ fragmentSniHosts: [sni], preferredSniHosts: [] });
    const empty = { fragmentSniHosts: [], preferredSniHosts: [] };
    expect(currentSniTransportHints(stored, now - 1)).toEqual(empty);
    expect(currentSniTransportHints(stored, now + 6 * 60 * 60_000)).toEqual(empty);
    expect(currentSniTransportHints(null, now)).toEqual(empty);
  });

  it("uses the explicit TLS or REALITY SNI and rejects non-TCP, sidecars and host aliases", () => {
    expect(transportSniMatches(outbound("tls", sni.toUpperCase()), [sni])).toBe(true);
    expect(transportSniMatches(outbound("reality", "unrelated.example", { security: "reality", realitySettings: { serverName: sni } }), [sni])).toBe(true);
    for (const candidate of [
      outbound("subdomain", `x.${sni}`), outbound("apex", "other.example"), outbound("quic", sni, { network: "quic" }),
      outbound("http3", sni, { tlsSettings: { serverName: sni, alpn: ["h3"] } }),
      outbound("http3-download", sni, { network: "xhttp", xhttpSettings: { downloadSettings: { network: "xhttp", tlsSettings: { alpn: ["h3-29"] } } } }),
      { ...outbound("trust", sni), protocol: "trusttunnel-h2" }, { ...outbound("tuic", sni), protocol: "tuic" },
      outbound("endpoint-is-not-sni", "", { tlsSettings: {} }), outbound("unsecured", sni, { security: "none" }),
    ]) expect(transportSniMatches(candidate, [sni])).toBe(false);
    expect(transportSniMatches(outbound("missing", sni), [])).toBe(false);
  });

  it("adds one existing TLS preset for the selected allowed tags without changing certificate or endpoint settings", () => {
    const main = outbound("main", sni);
    const config = { outbounds: [main, outbound("game", sni), outbound("unmatched", "other.example"),
      outbound("proxy-chain", sni, { sockopt: { dialerProxy: "original-proxy" } })] };
    const initial = structuredClone(config);
    expect(usesRemoteTlsFragment(main, [sni], true)).toBe(false);
    expect(usesRemoteTlsFragment({ ...main, proxySettings: { tag: "original-proxy" } }, [sni], false)).toBe(false);
    applyRemoteTlsFragment(config, [], ["main"]);
    applyRemoteTlsFragment(config, [sni], ["missing"]);
    expect(config).toEqual(initial);
    applyRemoteTlsFragment(config, [sni], ["main", "unmatched", "proxy-chain"]);
    expect(config.outbounds[0]).toMatchObject({
      tag: "main", settings: main.settings,
      streamSettings: { network: "tcp", security: "tls", tlsSettings: { serverName: sni, allowInsecure: false },
        sockopt: { domainStrategy: "UseIPv4", dialerProxy: "levik-fragment" } },
    });
    expect(config.outbounds.slice(1, 4)).toEqual(initial.outbounds.slice(1));
    expect(main).toEqual(initial.outbounds[0]);
    expect(config.outbounds[4]).toEqual({ tag: "levik-fragment", protocol: "freedom", settings: { domainStrategy: "AsIs", fragment: TLS_FRAGMENT_PRESET } });
    expect(buildRouteProbeConfig(config, "main", 48122, "a".repeat(48)).outbounds).toEqual([config.outbounds[0], config.outbounds[4]]);
    applyRemoteTlsFragment(config, [sni], ["main"]);
    expect(config.outbounds).toHaveLength(5);
  });

  it("uses a preferred SNI only within ordinary eligible ranking and never outranks a true route measurement", () => {
    const candidate = (id: string, latencyMs: number | null, extra: Partial<SmartCandidate> = {}): SmartCandidate => ({
      id, latencyMs, protocol: "vless-reality", silenceMeansDown: true, verdict: "works", load: 0.1, ...extra,
    });
    const plain = candidate("plain", 40);
    const preferred = candidate("preferred", 42, { preferredSni: true });
    expect(rankSmart([plain, preferred], null, null, now)[0]?.id).toBe("preferred");
    expect(rankSmart([plain, { ...preferred, latencyMs: 47 }], null, null, now)[0]?.id).toBe("plain");
    expect(rankSmart([plain, { ...preferred, latencyMs: null }], null, null, now)[0]?.id).toBe("plain");
    expect(rankSmart([plain, { ...preferred, full: true }], null, null, now)[0]?.id).toBe("plain");
    expect(rankSmart([plain, { ...preferred, routeDegraded: true }], null, null, now)[0]?.id).toBe("plain");
    const route = (medianMs: number): RouteMeasurement => ({ measuredAt: now, confidence: "measured", medianMs,
      jitterMs: 2, failureRate: 0, targets: 2, samples: 6, setupMs: 40, downMbps: 200, upMbps: 100 });
    expect(rankSmart([{ ...plain, route: route(40) }, preferred], null, null, now)[0]?.id).toBe("plain");
    expect(rankSmart([{ ...plain, route: route(40) }, { ...preferred, route: route(42) }], null, null, now)[0]?.id).toBe("preferred");
    expect(rankSmart([{ ...plain, route: route(40) }, { ...preferred, route: route(60) }], null, null, now)[0]?.id).toBe("plain");
  });
});
