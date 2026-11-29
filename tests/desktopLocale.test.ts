import { describe, expect, it } from "vitest";
import { desktopFeatureMessages } from "../src/desktop-core/renderer/featureLocale";
import { desktopMessages } from "../src/desktop-core/renderer/locale";
import { trafficHistoryMarkup, trafficStatsMarkup, TrafficRates, updateTrafficChart } from "../src/desktop-core/renderer/traffic";
import { resolveDesktopLocale } from "../src/desktop-core/shared/locale";
import { nativeMessages } from "../src/main/nativeLocale";
import { expiryNotices } from "../src/main/platform/notices";
import type { SubscriptionSummary } from "../src/shared/contracts";

describe("desktop locale", () => {
  it("honors the first supported system language and falls back to Russian", () => {
    expect(resolveDesktopLocale(["de-DE", "en-GB", "ru-RU"])).toBe("en");
    expect(resolveDesktopLocale([" RU_ru ", "en-US"])).toBe("ru");
    expect(resolveDesktopLocale(["de-DE", "fr-FR"])).toBe("ru");
    expect(resolveDesktopLocale([])).toBe("ru");
  });

  it("localizes Home, connection status, routing mode, and statistics", () => {
    const en = desktopMessages("en", "macos");
    expect(en.shell.home).toBe("Home");
    expect(en.status.connecting).toBe("Connecting");
    expect(en.home.connect).toBe("Connect VPN");
    expect(en.routing.global).toBe("All traffic");
    expect(en.stats.byteUnits).toEqual(["B", "KB", "MB", "GB"]);
    expect(desktopMessages("ru", "macos").home.connect).toBe("Подключить VPN");
  });

  it("localizes sign-in, device approval, and macOS profile settings", () => {
    const en = desktopMessages("en", "macos");
    expect(en.login.welcome).toBe("Welcome to Levik VPN");
    expect(en.login.signIn).toBe("Sign in with Levik Account");
    expect(en.login.numberLabel).toBe("Number");
    expect(en.pairing.connect).toBe("Connect a device");
    expect(en.profile.subtitle).toBe("Levik Account and macOS app preferences");
    expect(en.settings.trayIcon).toBe("Menu bar icon");
    expect(desktopMessages("ru", "macos").settings.splitTunnelHelp).toBe("Маршрутизация по приложениям macOS");
  });

  it("localizes server grouping, support actions, Remote, and file-transfer labels", () => {
    const en = desktopMessages("en", "macos");
    const features = desktopFeatureMessages("en");
    expect(en.servers.count(1)).toBe("1 server");
    expect(en.servers.count(2)).toBe("2 servers");
    expect(desktopMessages("ru", "macos").servers.count(22)).toBe("22 сервера");
    expect(en.support.title).toBe("Report a problem");
    expect(en.support.recheck).toBe("Check again");
    expect(features.drop.macFileManagerHint).toContain("Finder");
    expect(features.remote.diagnostics).toBe("Open diagnostics");
    expect(en.rules.appFilterUnsupported).toContain("all apps");
    expect(en.road.online("A Mac", en.road.direct)).toBe("Open: “A Mac”, home internet outside the VPN");
  });

  it("uses the resolved locale for macOS status and authorization copy", () => {
    const copy = nativeMessages(resolveDesktopLocale(["de-DE", "en-GB"]));
    expect(copy.menu.status.reconnecting).toBe("reconnecting");
    expect(copy.menu.modes.bypassRu).toBe("Sites outside Russia");
    expect(copy.dialogs.authorizeDetail).toContain("administrator password");
    expect(copy.notices.approveLoginDetail("macOS", "A Mac")).toContain("macOS · A Mac.");
    expect(nativeMessages("ru").menu.rules).toBe("Мои правила…");
  });

  it("localizes expiry reminders without replacing their keys or destinations", () => {
    const now = Date.parse("2026-11-29T10:00:00Z");
    const plan: SubscriptionSummary = {
      uuid: "plan-id", title: "Test plan", status: "active", expireAt: "2026-11-29T20:00:00Z",
      traffic: { usedBytes: 0, limitBytes: 0 },
      devices: { used: 0, limit: 0, items: [] },
      shield: { supported: false, enabled: false },
      actions: { renew: true, revokeDevice: false },
    };
    const [ru] = expiryNotices([plan], new Set(), now);
    const [en] = expiryNotices([plan], new Set(), now, "en");
    expect(ru?.notice.body).toBe("«Test plan» действует меньше суток. Продлите её в личном кабинете.");
    expect(en?.notice.body).toBe("“Test plan” expires in less than a day. Renew it in your account.");
    expect(en?.notice.tab).toBe(ru?.notice.tab);
    expect(en?.key).toBe(ru?.key);
    expect(ru && expiryNotices([plan], new Set([ru.key]), now, "en")).toEqual([]);
  });
});

describe("traffic locale", () => {
  it("keeps Russian defaults and localizes the English graph, columns, and UTC dates", () => {
    const days = [{ date: "2026-11-29", downloadBytes: 1024, uploadBytes: 18 }];
    expect(trafficStatsMarkup()).toBe(trafficStatsMarkup("ru"));
    expect(trafficStatsMarkup("en")).toContain(">Connection speed<");
    expect(trafficHistoryMarkup(days, String)).toBe(trafficHistoryMarkup(days, String, "ru"));
    expect(trafficHistoryMarkup(days, String, "en")).toContain('<time datetime="2026-11-29">Nov 29</time>');
    expect(trafficHistoryMarkup(days, String, "en")).toContain('<th scope="col">Downloaded</th>');
  });

  it("localizes live rate suffixes for both directions", () => {
    const download = { textContent: "" };
    const upload = { textContent: "" };
    const root = {
      querySelector(selector: string) {
        if (selector === "[data-speed-download]") return download;
        if (selector === "[data-speed-upload]") return upload;
        return null;
      },
    } as Pick<ParentNode, "querySelector"> as ParentNode;
    updateTrafficChart(root, new TrafficRates(), String, "en");
    expect(download.textContent).toBe("0/s");
    expect(upload.textContent).toBe("0/s");
    updateTrafficChart(root, new TrafficRates(), String);
    expect(download.textContent).toBe("0/с");
    expect(upload.textContent).toBe("0/с");
  });
});
