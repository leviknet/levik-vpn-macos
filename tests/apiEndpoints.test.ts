import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiEndpoints, DEFAULT_API_ORIGIN } from "../src/main/api/apiEndpoints";
import { MobileApiClient } from "../src/main/api/mobileApiClient";
import { DeviceIdentity } from "../src/main/security/deviceIdentity";
import { RequestSigner } from "../src/main/security/requestSigner";
import { useEndpointsDocument } from "../src/main/platform/serviceEndpoints";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useEndpointsDocument(null);
});

const healthy = () => new Response('{"ok":true}', {
  headers: { "Content-Type": "application/json" },
});

describe("trusted API endpoint discovery", () => {
  it("uses an unauthenticated health check to select the available new domain", async () => {
    const fetchMock = vi.fn(async (url: URL, init?: RequestInit) => {
      expect(init?.credentials).toBe("omit");
      expect(init?.redirect).toBe("error");
      expect(init?.headers).toEqual({ Accept: "application/json" });
      if (url.hostname.startsWith("api.")) throw new TypeError("blocked");
      return healthy();
    });
    vi.stubGlobal("fetch", fetchMock);
    const endpoints = new ApiEndpoints(DEFAULT_API_ORIGIN);
    expect((await endpoints.resolve()).origin).toBe("https://leviknet.org");
    await endpoints.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("selects a healthy mirror immediately while the primary connection hangs", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const fetchMock = vi.fn(async (url: URL, init?: RequestInit) => {
      signals.push(init?.signal);
      if (url.hostname === "leviknet.org") return healthy();
      if (url.hostname === "api.leviknet.org") return new Response("blocked", { headers: { "Content-Type": "text/html" } });
      return new Promise<Response>(() => {});
    });
    vi.stubGlobal("fetch", fetchMock);
    const endpoints = new ApiEndpoints(DEFAULT_API_ORIGIN);
    const [first, second] = await Promise.all([endpoints.resolve(), endpoints.resolve()]);
    expect(first.origin).toBe("https://leviknet.org");
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(signals.every((signal) => signal?.aborted)).toBe(true);
  });

  it("bounds discovery even when signed-config refresh hangs", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("blocked"); }));
    const refresh = vi.fn(() => new Promise<boolean>(() => {}));
    const result = new ApiEndpoints(DEFAULT_API_ORIGIN, refresh).resolve();
    const assertion = expect(result).rejects.toThrow("Levik API is unavailable");
    await vi.advanceTimersByTimeAsync(4_500);
    await assertion;
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([
    [302, "text/html", "redirect"],
    [200, "text/html", "<html>Blocked</html>"],
    [200, "application/json", "{ broken"],
    [403, "application/json", '{"blocked":true}'],
    [451, "text/html", "Blocked"],
  ])("selects a different origin on the next API operation after %s %s", async (status, contentType, body) => {
    const fetchMock = vi.fn(async (url: URL, init?: RequestInit) => {
      if (url.pathname === "/api/health") return healthy();
      expect(init?.redirect).toBe("error");
      if (url.origin === DEFAULT_API_ORIGIN) {
        return new Response(body, { status, headers: { "Content-Type": contentType } });
      }
      return healthy();
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = new MobileApiClient(DEFAULT_API_ORIGIN, new RequestSigner(DeviceIdentity.create()), "1.0.0");
    await expect(client.account("token")).rejects.toThrow();
    await expect(client.account("token")).resolves.toMatchObject({ ok: true });
    const operations = fetchMock.mock.calls.filter(([url]) => url.pathname !== "/api/health");
    expect(operations).toHaveLength(2);
    expect(operations[0]?.[0].origin).toBe(DEFAULT_API_ORIGIN);
    expect(operations[1]?.[0].origin).not.toBe(DEFAULT_API_ORIGIN);
  });

  it("drops an already selected origin when its signed document expires", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-05-01T00:00:00Z"));
    useEndpointsDocument({ sequence: 2, apiOrigins: ["https://temporary.example"], webOrigin: "https://leviknet.org",
      configUrls: [], expiresAt: Date.now() + 2_000 });
    const fetchMock = vi.fn(async (url: URL) => {
      if (url.hostname === "temporary.example" || Date.now() >= Date.parse("2030-05-01T00:00:02Z")) return healthy();
      throw new TypeError("blocked");
    });
    vi.stubGlobal("fetch", fetchMock);
    const endpoints = new ApiEndpoints(DEFAULT_API_ORIGIN);
    expect((await endpoints.resolve()).origin).toBe("https://temporary.example");

    vi.setSystemTime(new Date("2030-05-01T00:00:02Z"));
    fetchMock.mockClear();
    expect((await endpoints.resolve()).origin).toBe(DEFAULT_API_ORIGIN);
    expect(fetchMock.mock.calls.some(([url]) => url.hostname === "temporary.example")).toBe(false);
  });

  it("retains the legacy API as the last trusted fallback", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      if (!url.hostname.endsWith(".com")) throw new TypeError("blocked");
      return healthy();
    }));
    expect((await new ApiEndpoints(DEFAULT_API_ORIGIN).resolve()).origin).toBe("https://leviknet.com");
  });

  it("asks for a newer signed host list once every known host fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      if (url.hostname !== "api.reserve.example") throw new TypeError("blocked");
      return healthy();
    }));
    const refresh = vi.fn(async () => {
      useEndpointsDocument({ sequence: 2, apiOrigins: ["https://api.reserve.example"], webOrigin: "https://leviknet.org", configUrls: [] });
      return true;
    });
    expect((await new ApiEndpoints(DEFAULT_API_ORIGIN, refresh).resolve()).origin).toBe("https://api.reserve.example");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not discover production origins for an explicit override", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await new ApiEndpoints("https://custom.example").resolve()).origin).toBe("https://custom.example");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["http://leviknet.org", "https://user@leviknet.org", "https://leviknet.org/?token=x", "https://leviknet.org/#fragment"])("rejects an unsafe origin %s", (origin) => {
    expect(() => new ApiEndpoints(origin)).toThrow();
  });

  it("never replays a POST after an ambiguous network failure", async () => {
    const fetchMock = vi.fn(async (_url: URL, init?: RequestInit) => {
      if (init?.method === "GET") return healthy();
      throw new TypeError("response lost after sending");
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = new MobileApiClient(DEFAULT_API_ORIGIN, new RequestSigner(DeviceIdentity.create()), "1.0.0");
    await expect(client.authorizeActivation("token", "ABCD-EFGH-JKMN-PQRS")).rejects.toThrow();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  });
});
