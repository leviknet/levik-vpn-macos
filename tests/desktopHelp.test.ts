import { describe, expect, it, vi } from "vitest";
import { accessView, preferredSubscription } from "../src/desktop-core/shared/access";
import { parseSiteRequest } from "../src/desktop-core/shared/serviceCheck";
import { checkSite, routeExplanation, serviceResult, statusOfPage } from "../src/desktop-core/main/platform/serviceCheck";
import { publicIp } from "../src/main/vpn/externalPool";
import { tryAlternative } from "../src/desktop-core/main/platform/connectionRepair";

const active = { uuid: "active", status: "active", expireAt: null };
const expired = { uuid: "old", status: "active", expireAt: "2020-01-01T00:00:00Z" };
const home = {
  status: "disconnected" as const, settings: { killSwitch: false },
  selectedSubscriptionId: "active", account: { subscriptions: [active] }, servers: [{}],
};

describe("home access", () => {
  it("only offers a trial if the account confirmed eligibility", () => {
    expect(accessView({ ...home, account: null, servers: [] })).toBe("loading");
    expect(accessView({ ...home, account: null, accessCheck: "accountError" })).toBe("accountError");
    expect(accessView({ ...home, account: { subscriptions: [] } })).toBe("plans");
    expect(accessView({ ...home, account: { subscriptions: [], trialEligible: true } })).toBe("trial");
    expect(accessView({ ...home, selectedSubscriptionId: "old", account: { subscriptions: [expired] } })).toBe("renew");
  });
  it("preserves cached access and an active connection while allowing profile retry", () => {
    expect(accessView({ ...home, account: null })).toBeNull();
    expect(accessView({ ...home, servers: [] })).toBe("profileError");
    expect(accessView({ ...home, status: "connected", accessCheck: "profileError" })).toBeNull();
    expect(accessView({ ...home, status: "error", settings: { killSwitch: true }, account: null, servers: [] })).toBeNull();
    expect(preferredSubscription([expired, active], "old")).toBe("active");
    expect(preferredSubscription([active, { ...active, uuid: "other" }], "other")).toBe("other");
  });
});

describe("selected service", () => {
  it("checks only predefined sites or public host names", async () => {
    for (const host of ["https://example.com", "127.0.0.1", "test.local", "host:80", "one.com/path", "example.com#", "a@b.org"]) {
      expect(() => parseSiteRequest({ site: "custom", host })).toThrow();
    }
    expect(parseSiteRequest({ site: "custom", host: "TEST.org" })).toEqual({ site: "custom", host: "test.org" });
    for (const address of ["127.0.0.1", "::1", "169.254.169.254", "192.168.1.1"]) expect(publicIp(address)).toBe(false);
    const fetch = vi.fn(async () => new Response(null, { status: 403 }));
    for (const site of ["openai", "telegram", "youtube", "instagram", "discord"] as const) {
      expect(await checkSite({ site }, publicIp, fetch)).toBe("limited");
    }
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(statusOfPage(429)).toBe("limited");
    expect(statusOfPage(204)).toBe("available");
  });
  it("keeps typed addresses out of the report and avoids advising a global switch", () => {
    const site = { site: "custom" as const, host: "personal.org" };
    const summary = serviceResult(site, "failed", null, true, "ru");
    expect(JSON.stringify(summary)).not.toContain(site.host);
    expect(summary.action).toBeNull();
    expect(routeExplanation(site, undefined, null, true, true, "en")).toContain("exclusions");
  });
});

describe("one repair attempt", () => {
  it("only confirms a verified change and restores automatic mode", async () => {
    const test = vi.fn(async () => true);
    const routes = {
      mainServerId: "a", mainSelectionCertain: true, setAutomaticEnabled: vi.fn(async () => true),
      selectMain: vi.fn(async (id: string, verify?: () => Promise<boolean>) => {
        if (await verify?.()) routes.mainServerId = id;
        return { status: "applied" as const, serverId: id };
      }),
    };
    const options = { routes, current: () => true, canRestoreAuto: () => true, locale: "en" as const, test };
    expect((await tryAlternative({ ...options, id: "a" })).verdict).toBe("REPAIR_NONE");
    expect((await tryAlternative({ ...options, id: "b" })).verdict).toBe("REPAIR_RECOVERED");
    expect(test).toHaveBeenCalledOnce();
    expect(routes.setAutomaticEnabled).toHaveBeenCalledWith(true);
    expect((await tryAlternative({ ...options, id: "c", current: () => false })).verdict).toBe("REPAIR_CANCELLED");
    expect(routes.selectMain).toHaveBeenCalledOnce();
  });
});
