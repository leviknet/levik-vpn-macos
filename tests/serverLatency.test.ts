import { afterEach, describe, expect, it, vi } from "vitest";
import { retainedEndpointPings } from "../src/main/vpn/serverPinger";
import { TunnelPings } from "../src/desktop-core/main/vpn/tunnelPings";
import * as probes from "../src/desktop-core/main/vpn/routeProbe";
import { dashboard } from "../src/desktop-core/renderer/desktopUI";
import { ServerCatalog } from "../src/desktop-core/renderer/servers";

afterEach(() => { vi.restoreAllMocks(); });

describe("server latency on the home screen and in the catalog", () => {
  const auth = { user: "test", password: "0".repeat(48), port: 47187 };
  const round = () => ({
    auth, network: "wifi", candidates: [{ id: "de", port: 47200 }, { id: "nl", port: 47201 }],
    eligible: (id: string) => id === "de", changed: vi.fn(),
  });

  it("only carries over successful direct results for unchanged transports in the same subscription", () => {
    const server = (id: string, port = 443) => ({ id, countryCode: "DE", outbound: { protocol: "vless", settings: { address: "example.com", port } } });
    const before = { subscriptionId: "one", servers: [server("a"), server("b"), server("c"), server("d")] };
    const after = { subscriptionId: "one", servers: [server("d"), server("b", 444), server("a"), server("e")] };
    const values = { a: 43, b: 25, c: 66, d: null };
    expect(retainedEndpointPings(before, after, values)).toEqual({ a: 43 });
    expect(retainedEndpointPings(before, { ...after, subscriptionId: "two" }, values)).toEqual({});
    expect(retainedEndpointPings(null, after, values)).toEqual({});
  });

  it("uses only installed authenticated routes, skips setup time and never replaces an existing sample", async () => {
    const pings = new TunnelPings();
    const close = vi.fn(async () => {});
    const latency = vi.fn().mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ values: [38, 800, 41], setupMs: 1200, failed: 0 });
    const open = vi.spyOn(probes, "openExistingRouteProbe").mockResolvedValue({ latency, transfer: vi.fn(), close });
    const request = round();
    await Promise.all([pings.refresh(request), pings.refresh(request)]);
    expect(open).toHaveBeenCalledExactlyOnceWith(47200, auth, expect.any(AbortSignal), { verifyData: false });
    expect(close).toHaveBeenCalledOnce();
    expect(request.changed).toHaveBeenCalledOnce();
    const values = { de: null };
    pings.fill(values, ["de", "nl"], auth, "wifi");
    expect(values).toEqual({ de: 41 });
    const direct = { de: 23 };
    pings.fill(direct, ["de"], auth, "wifi");
    expect(direct).toEqual({ de: 23 });
    const unrelated = {};
    pings.fill(unrelated, ["de"], auth, "mobile");
    pings.fill(unrelated, ["de"], { ...auth }, "wifi");
    pings.fill(unrelated, ["nl"], auth, "wifi");
    expect(unrelated).toEqual({});
  });

  it("discards a late reply when the tunnel is replaced", async () => {
    const pings = new TunnelPings();
    const request = round();
    const close = vi.fn(async () => {});
    vi.spyOn(probes, "openExistingRouteProbe").mockResolvedValue({
      latency: async () => { pings.clear(); return { values: [20], setupMs: 1, failed: 0 }; },
      transfer: vi.fn(), close,
    });
    await pings.refresh(request);
    const values = {};
    pings.fill(values, ["de"], auth, "wifi");
    expect(values).toEqual({});
    expect(request.changed).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it("renders a missing measurement and the same measured value on both screens", () => {
    const home = (latency: number | null | undefined) => dashboard({
      status: "connected", busy: false, canDisconnect: true, disabled: false, pausedUntil: "", duration: "",
      selected: { id: "de", title: "Berlin", caption: "", flagSvg: "", latency }, favorites: [], options: "",
      canChoose: true, mode: "global", detail: "", notice: "", uncertain: false, download: "", upload: "",
    }, "ru", String);
    const catalog = (latency: number | null | undefined) => new ServerCatalog().render({
      snapshot: { status: "connected", selectedServerId: "de" }, locale: "ru",
      automatic: false, automaticName: null, automaticLatency: "", manualId: "de", advanced: false,
      unlimitedId: null, searchIcon: "", escape: String,
      countries: [{ code: "DE", title: "Germany", aliases: [], flag: "", nodes: [
        { id: "de", label: "Berlin", latency, favorite: false, maintenance: "", load: null, protocol: "vless", variants: [] },
      ] }],
    });
    for (const render of [home, catalog]) {
      expect(render(undefined)).toContain("не измерен");
      expect(render(null)).toContain("нет ответа");
      expect(render(45)).toContain("45 мс");
    }
  });
});
