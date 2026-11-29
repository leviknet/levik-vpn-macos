import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BUILT_IN_ENDPOINTS,
  fetchEndpointsDocument,
  serviceEndpoints,
  ServiceEndpointsStore,
  useEndpointsDocument,
  verifyEndpointsDocument,
  websiteHosts,
} from "../src/main/platform/serviceEndpoints";
import { cabinetFallbackUrl, isAllowedExternalUrl, isHandoffUrl } from "../src/main/platform/links";

const fixture = (name: string) => readFile(join(__dirname, "fixtures", name));
const testKeys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });

function signed(document: Record<string, unknown>) {
  const body = Buffer.from(JSON.stringify(document));
  return { body, signature: sign("sha256", body, { key: testKeys.privateKey, dsaEncoding: "der" }).toString("base64") };
}

const valid = {
  schema: 1,
  sequence: 7,
  apiOrigins: ["https://api.reserve.example", "https://api.reserve.example", "http://plain.example", "https://x.example/path"],
  webOrigin: "https://site.example",
  configUrls: ["https://mirror.example/levik-config-v1.json", "https://mirror.example/other.txt"],
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  useEndpointsDocument(null);
});

describe("signed service endpoints", () => {
  it("accepts the published document with the key built into the app", async () => {
    const document = verifyEndpointsDocument(await fixture("levik-config-v1.json"), (await fixture("levik-config-v1.json.sig")).toString());
    expect(document?.sequence).toBeGreaterThanOrEqual(1);
    expect(document?.apiOrigins[0]).toBe("https://api.cloudnote-sync.xyz");
  });

  it("rejects a document changed after signing", async () => {
    const body = Buffer.from((await fixture("levik-config-v1.json")).toString().replace("cloudnote-sync.xyz", "attacker.example"));
    expect(verifyEndpointsDocument(body, (await fixture("levik-config-v1.json.sig")).toString())).toBeNull();
  });

  it("keeps only clean HTTPS origins and JSON mirrors", () => {
    const { body, signature } = signed(valid);
    expect(verifyEndpointsDocument(body, signature, testKeys.publicKey)).toEqual({
      sequence: 7,
      apiOrigins: ["https://api.reserve.example"],
      webOrigin: "https://site.example",
      configUrls: ["https://mirror.example/levik-config-v1.json"],
    });
  });

  it("reads the opt-in release control and dedicated HTTPS mirrors from the signed document", () => {
    const { body, signature } = signed({ ...valid, desktopReleaseControl: true,
      updateOrigins: ["https://updates.example", "https://updates.example", "http://plain.example", "https://updates.example/file"] });
    const document = verifyEndpointsDocument(body, signature, testKeys.publicKey);
    expect(document).toMatchObject({ desktopReleaseControl: true, updateOrigins: ["https://updates.example"] });
    useEndpointsDocument(document);
    expect(serviceEndpoints()).toMatchObject({ desktopReleaseControl: true, updateOrigins: ["https://updates.example"] });
  });

  it("validates the config key and lifetime while accepting the legacy format", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-05-01T00:00:00Z"));
    const extended = { ...valid, keyId: "levik-config-p256-v1", issuedAt: "2030-04-01T00:00:00Z", expiresAt: "2030-06-01T00:00:00Z" };
    const verify = (value: Record<string, unknown>) => {
      const { body, signature } = signed(value);
      return verifyEndpointsDocument(body, signature, testKeys.publicKey);
    };
    expect(verify(valid)).toMatchObject({ sequence: 7 });
    expect(verify(extended)).toMatchObject({ expiresAt: Date.parse(extended.expiresAt) });
    expect(verify({ ...extended, keyId: "unknown-key" })).toBeNull();
    expect(verify({ ...extended, expiresAt: "2030-05-01T00:00:00Z" })).toBeNull();
    expect(verify({ ...extended, expiresAt: extended.issuedAt })).toBeNull();
    expect(verify({ ...extended, issuedAt: "2030-04-31T00:00:00Z" })).toBeNull();
    expect(verify({ ...extended, issuedAt: undefined })).toBeNull();
  });

  it("retires expired cached hosts without accepting an older signed rollback after restart", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-05-01T00:00:00Z"));
    const current = signed({ ...valid, issuedAt: "2030-04-01T00:00:00Z", expiresAt: "2030-06-01T00:00:00Z",
      updateOrigins: ["https://updates.example"], desktopReleaseControl: true });
    const older = signed({ ...valid, sequence: 6 });
    const newer = signed({ ...valid, sequence: 8 });
    let advertised = older;
    const fetchMock = vi.fn(async (url: string) => new Response(url.endsWith(".sig") ? advertised.signature : advertised.body));
    const directory = await mkdtemp(join(tmpdir(), "levik-endpoints-expiry-"));
    try {
      const path = join(directory, "service-endpoints.json");
      await writeFile(path, JSON.stringify({ body: current.body.toString("base64"), signature: current.signature }));
      const store = new ServiceEndpointsStore(path, fetchMock as typeof fetch, testKeys.publicKey);
      await store.load();
      expect(serviceEndpoints()).toMatchObject({ sequence: 7, webOrigin: "https://site.example", desktopReleaseControl: true });
      vi.setSystemTime(new Date("2030-06-01T00:00:00Z"));
      expect(serviceEndpoints()).toEqual({ ...BUILT_IN_ENDPOINTS, sequence: 7 });
      expect(websiteHosts()).not.toContain("site.example");

      useEndpointsDocument(null);
      await new ServiceEndpointsStore(path, fetchMock as typeof fetch, testKeys.publicKey).load();
      expect(serviceEndpoints()).toEqual({ ...BUILT_IN_ENDPOINTS, sequence: 7 });
      expect(await store.refresh()).toBe(false);
      advertised = newer;
      expect(await store.refresh()).toBe(true);
      expect(serviceEndpoints()).toMatchObject({ sequence: 8, webOrigin: "https://site.example" });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("skips expired documents when discovering an updated config", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2030-05-01T00:00:00Z"));
    const expired = signed({ ...valid, sequence: 8, issuedAt: "2030-03-01T00:00:00Z", expiresAt: "2030-04-01T00:00:00Z" });
    const live = signed({ ...valid, sequence: 9, issuedAt: "2030-04-01T00:00:00Z", expiresAt: "2030-06-01T00:00:00Z" });
    const fetchMock = vi.fn(async (url: string) => {
      const selected = new URL(url).hostname === "stale.example" ? expired : live;
      return new Response(url.endsWith(".sig") ? selected.signature : selected.body);
    });
    const next = await fetchEndpointsDocument(["https://stale.example/config.json", "https://fresh.example/config.json"],
      8, fetchMock as typeof fetch, testKeys.publicKey);
    expect(next?.document.sequence).toBe(9);
  });

  it.each([
    { ...valid, schema: 2 },
    { ...valid, sequence: 0 },
    { ...valid, apiOrigins: ["http://plain.example"] },
    { ...valid, webOrigin: "https://site.example/path" },
  ])("rejects an invalid document %#", (document) => {
    const { body, signature } = signed(document);
    expect(verifyEndpointsDocument(body, signature, testKeys.publicKey)).toBeNull();
  });

  it("puts the signed hosts before the built-in ones and follows the website", () => {
    useEndpointsDocument({ sequence: 3, apiOrigins: ["https://api.reserve.example"], webOrigin: "https://site.example", configUrls: [] });
    expect(serviceEndpoints().apiOrigins).toEqual(["https://api.reserve.example", ...BUILT_IN_ENDPOINTS.apiOrigins]);
    expect(serviceEndpoints().configUrls).toEqual([...BUILT_IN_ENDPOINTS.configUrls]);
    expect(cabinetFallbackUrl("/dashboard/plans")).toBe("https://site.example/dashboard/plans");
    expect(websiteHosts().has("leviknet.org")).toBe(true);
    expect(isAllowedExternalUrl("https://www.site.example/status")).toBe(true);
    expect(isAllowedExternalUrl("https://evil.example/")).toBe(false);
    expect(isHandoffUrl(`https://site.example/handoff?token=${"a".repeat(43)}`)).toBe(true);
  });

  it("skips broken mirrors and older documents", async () => {
    const body = await fixture("levik-config-v1.json");
    const signature = await fixture("levik-config-v1.json.sig");
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("https://blocked.example")) throw new TypeError("blocked");
      if (url.startsWith("https://missing.example")) return new Response("", { status: 404 });
      return new Response(url.endsWith(".sig") ? signature : body);
    });
    const urls = ["https://blocked.example/a.json", "https://missing.example/a.json", "https://good.example/a.json"];
    expect((await fetchEndpointsDocument(urls, 1, fetchMock as typeof fetch))?.document.apiOrigins[0]).toBe("https://api.cloudnote-sync.xyz");
    expect(await fetchEndpointsDocument(urls, 1_000, fetchMock as typeof fetch)).toBeNull();
  });

  it("stores the signed bytes and verifies them again on load", async () => {
    const body = await fixture("levik-config-v1.json");
    const signature = await fixture("levik-config-v1.json.sig");
    const fetchMock = vi.fn(async (url: string) => new Response(url.endsWith(".sig") ? signature : body));
    const path = join(await mkdtemp(join(tmpdir(), "levik-endpoints-")), "service-endpoints.json");
    const store = new ServiceEndpointsStore(path, fetchMock as typeof fetch);
    expect(await store.refresh()).toBe(true);
    expect(await store.refresh()).toBe(false);

    useEndpointsDocument(null);
    await new ServiceEndpointsStore(path).load();
    expect(serviceEndpoints().sequence).toBeGreaterThanOrEqual(1);

    const stored = JSON.parse(await readFile(path, "utf8")) as { body: string; signature: string };
    const forged = Buffer.from(stored.body, "base64").toString().replace("cloudnote-sync.xyz", "attacker.example");
    await writeFile(path, JSON.stringify({ ...stored, body: Buffer.from(forged).toString("base64") }));
    useEndpointsDocument(null);
    await new ServiceEndpointsStore(path).load();
    expect(serviceEndpoints().sequence).toBe(0);
  });
});
