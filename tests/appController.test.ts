import * as pingProfiles from "../src/main/vpn/tunnelProfile";
import * as pingRoutes from "../src/main/vpn/serviceRoutes";
import * as livePingProbes from "../src/desktop-core/main/vpn/routeProbe";
import { mainServerSourceKey as pingSourceKey } from "../src/desktop-core/main/vpn/manualHotSwitch";
import * as updateNews from "../src/desktop-core/main/updateNews";
import * as supportNotes from "../src/main/diagnostics/supportNote";
import { createReplyKey, openReply } from "../src/main/platform/remoteCommands";
import { describe, expect, it, vi } from "vitest";
import type { AuthChallengeResponse } from "../src/main/api/models";

vi.mock("electron", () => ({
  app: {
    getPath: () => "/tmp/levik-vpn-macos-test",
    getVersion: () => "1.0.0",
    isPackaged: true,
  },
}));

vi.mock("../src/main/update/appUpdater", () => ({
  AppUpdater: class AppUpdater {
    on(): this {
      return this;
    }
  },
}));

import { AppController } from "../src/main/appController";
import { nodeIdForHost } from "../src/main/platform/favoriteNodes";

describe("timed VPN pause", () => {
  it("waits until the scheduled time and ignores automatic connects during pause", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const controller = new AppController();
      const state = Reflect.get(controller, "state");
      state.status = "connected";
      Reflect.set(controller, "xray", { isRunning: () => false });
      const stop = vi.fn(async () => { state.status = "disconnected"; });
      Reflect.set(controller, "stopConnection", stop);

      await controller.pauseVpn(15);
      expect(stop).toHaveBeenCalledWith("user", "pause");
      expect(controller.snapshot().pauseUntil).toBe(Date.now() + 15 * 60_000);
      // No loaded profile: accidentally entering normal connect would throw.
      await expect(controller.connect("auto_connect")).resolves.toBeUndefined();
      const connect = vi.spyOn(controller, "connect").mockResolvedValue();
      await vi.advanceTimersByTimeAsync(15 * 60_000 - 1);
      expect(connect).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(connect).toHaveBeenCalledExactlyOnceWith("auto_connect");
      expect(controller.snapshot().pauseUntil).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels the scheduled reconnect when the user connects manually", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const controller = new AppController();
      const state = Reflect.get(controller, "state");
      state.status = "connected";
      Reflect.set(controller, "xray", { isRunning: () => true });
      Reflect.set(controller, "stopConnection", vi.fn(async () => {}));
      await controller.pauseVpn(60);
      const connect = vi.spyOn(controller, "connect");
      await controller.connect();
      expect(controller.snapshot().pauseUntil).toBeNull();
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(connect).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("desktop update preferences", () => {
  it("installs at exit only when enabled and the update is ready", () => {
    const controller = new AppController();
    const state = Reflect.get(controller, "state");
    const snapshot = vi.fn(() => ({ status: "downloaded" }));
    Reflect.set(controller, "updater", { snapshot });
    expect(controller.hasUpdateReadyOnQuit()).toBe(false);
    state.settings = { ...state.settings, autoInstallUpdates: true };
    expect(controller.hasUpdateReadyOnQuit()).toBe(true);
    snapshot.mockReturnValue({ status: "downloading" });
    expect(controller.hasUpdateReadyOnQuit()).toBe(false);
  });

  it("uses the installed changelog for a legacy update and never shows a blank card", async () => {
    const bundled = vi.spyOn(updateNews, "bundledReleaseNotes");
    try {
      for (const notes of ["Bundled changes", null]) {
        const controller = new AppController();
        const version = controller.snapshot().appVersion;
        const remove = vi.fn(async () => {});
        Reflect.set(controller, "loadString", async () => JSON.stringify({ version, title: null, notes: " " }));
        Reflect.set(controller, "secureStore", { remove });
        bundled.mockResolvedValueOnce(notes);
        await Reflect.get(controller, "loadUpdateNews").call(controller);
        expect(controller.snapshot().updateNews).toEqual(notes ? { version, title: null, notes } : undefined);
        expect(remove).toHaveBeenCalledExactlyOnceWith("update_news");
      }
    } finally {
      bundled.mockRestore();
    }
  });

  it("keeps the system notification to a single summary", () => {
    const controller = new AppController();
    const notify = vi.fn();
    controller.on("notify", notify);
    Reflect.get(controller, "state").update.releaseNotes = "- Исправили поиск сервера. Подробности ниже.\n- Другие изменения.";
    Reflect.get(controller, "announceUpdate").call(controller, "9.9.9");
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ body: "Исправили поиск сервера." }));
  });

  it("shows saved update notes only after the target version is installed", async () => {
    const controller = new AppController();
    const remove = vi.fn(async () => {});
    const load = vi.fn(async () => JSON.stringify({ version: "9.9.999", title: "Новое", notes: "Новые настройки" }));
    Reflect.set(controller, "loadString", load);
    Reflect.set(controller, "secureStore", { remove });
    const readNotice = Reflect.get(controller, "loadUpdateNews") as () => Promise<void>;
    await readNotice.call(controller);
    expect(controller.snapshot().updateNews).toBeUndefined();
    expect(remove).not.toHaveBeenCalled();

    const { appVersion: version } = controller.snapshot();
    load.mockResolvedValueOnce(JSON.stringify({ version, title: "Новое", notes: "Новые настройки" }));
    await readNotice.call(controller);
    expect(controller.snapshot().updateNews).toEqual({ version, title: "Новое", notes: "Новые настройки" });
    expect(remove).toHaveBeenCalledExactlyOnceWith("update_news");
  });
});

describe("hard protocol restrictions", () => {
  const vless = { id: "primary", tag: "primary", name: "Primary", countryCode: "DE", outbound: { protocol: "vless", streamSettings: { network: "xhttp" } } };
  const other = { id: "reserve", tag: "reserve", name: "Reserve", countryCode: "FI", outbound: { protocol: "hysteria2" } };
  function restricted() {
    const controller = new AppController();
    const state = Reflect.get(controller, "state");
    Object.assign(state, { servers: [vless, other], selectedServerId: vless.id });
    state.settings = { ...state.settings, automaticServer: true };
    Reflect.set(controller, "remoteStored", { fetchedAt: Date.now(), config: { maintenance: [], nodeLoad: {},
      disabledProtocols: { global: ["vless-xhttp"], operator: [] } } });
    return { controller, state };
  }

  it("rejects a disabled manual choice and leaves a permitted automatic candidate", async () => {
    const { controller } = restricted();
    await expect(controller.chooseServer(vless.id)).rejects.toThrow("протокол временно недоступен");
    expect(controller.snapshot().settings.automaticServer).toBe(true);
    const candidates = Reflect.get(controller, "automaticCandidates") as (servers: Array<typeof vless | typeof other>) => unknown[];
    expect(candidates.call(controller, [vless, other])).toEqual([other]);
  });

  it("replaces a newly disabled Auto transport and stops a manual session with no allowed target", async () => {
    const { controller, state } = restricted();
    state.status = "connected";
    Reflect.set(controller, "lastConfig", {});
    Reflect.set(controller, "xray", { isRunning: () => true });
    const replace = vi.spyOn(controller, "selectServer").mockResolvedValue();
    const stop = vi.fn(async () => {});
    Reflect.set(controller, "stopTunnelForReplacement", stop);
    const enforce = Reflect.get(controller, "enforceProtocolRestrictions") as () => Promise<boolean>;

    expect(await enforce.call(controller)).toBe(true);
    expect(replace).toHaveBeenCalledExactlyOnceWith(other.id);

    state.settings.automaticServer = false;
    expect(await enforce.call(controller)).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
    expect(controller.snapshot()).toMatchObject({ status: "error", sessionStartedAt: null });
  });
});

describe("DNS settings sync rollout", () => {
  it.each([false, true])("only sends a preset when Air advertises support (enabled: %s)", async (enabled) => {
    const controller = new AppController();
    const state = Reflect.get(controller, "state");
    state.settings = { ...state.settings, syncSettings: true };
    Reflect.set(controller, "accessToken", "test-token");
    Reflect.set(controller, "identity", { deviceId: () => "test-device" });
    Reflect.set(controller, "favoritesJoined", true);
    Reflect.set(controller, "pendingSync", { dnsProvider: "adguard" });
    Reflect.set(controller, "secureStore", { put: vi.fn(async () => {}) });
    if (enabled) {
      Reflect.set(controller, "remoteStored", { config: { flags: { sync_dns_provider: { enabled: true, rolloutPercent: 100 } } } });
    }
    const document = { ok: true, revision: 1, settings: {} };
    const settings = vi.fn(async () => document);
    const updateSettings = vi.fn(async () => document);
    Reflect.set(controller, "api", { settings, updateSettings });

    const exchange = Reflect.get(controller, "exchangeSettings") as () => Promise<void>;
    await exchange.call(controller);

    if (enabled) {
      expect(updateSettings).toHaveBeenCalledWith("test-token", { dnsProvider: "adguard" });
      expect(settings).not.toHaveBeenCalled();
    } else {
      expect(updateSettings).not.toHaveBeenCalled();
      expect(settings).toHaveBeenCalledWith("test-token");
      expect(Reflect.get(controller, "pendingSync")).toEqual({ dnsProvider: "adguard" });
    }
  });
});

describe("AppController login lifecycle", () => {
  it("does not resume login after cancellation while the challenge is pending", async () => {
    let resolveChallenge: ((challenge: AuthChallengeResponse) => void) | undefined;
    const createChallenge = vi.fn(
      () => new Promise<AuthChallengeResponse>((resolve) => {
        resolveChallenge = resolve;
      }),
    );
    const pollStatus = vi.fn();
    const controller = new AppController();
    Reflect.set(controller, "api", { createChallenge, pollStatus });
    Reflect.set(controller, "identity", {
      publicKeySpkiBase64Url: () => "public-key",
    });
    Reflect.set(controller, "secureStore", { get: vi.fn(() => Promise.resolve(null)), put: vi.fn() });
    controller.cancelLogin();

    const changed = vi.fn();
    controller.on("changed", changed);
    const login = controller.beginLogin();
    await vi.waitFor(() => expect(createChallenge).toHaveBeenCalledOnce());
    controller.cancelLogin();
    const snapshotAfterCancellation = controller.snapshot();
    const changesAfterCancellation = changed.mock.calls.length;

    resolveChallenge?.({
      ok: true,
      loginToken: "login-token",
      activationUriComplete: "https://leviknet.com/activate?code=ABCD-EFGH",
      activationCode: "ABCD-EFGH",
      pollIntervalSeconds: 2,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    await expect(login).rejects.toThrow("Вход отменён");
    expect(createChallenge).toHaveBeenCalledWith(expect.objectContaining({ numberMatchSupported: true }));
    expect(createChallenge).not.toHaveBeenCalledWith(expect.objectContaining({ accountHint: expect.anything() }));
    expect(pollStatus).not.toHaveBeenCalled();
    expect(controller.snapshot()).toEqual(snapshotAfterCancellation);
    expect(changed).toHaveBeenCalledTimes(changesAfterCancellation);
  });

  it("moves off a server before its maintenance and says so", async () => {
    const server = (id: string, address: string) => ({
      id, tag: id, name: id.toUpperCase(), countryCode: "DE", outbound: { protocol: "vless", settings: { vnext: [{ address }] } },
    });
    const controller = new AppController();
    controller.cancelLogin();
    const now = Date.now();
    Reflect.set(controller, "remoteStored", {
      config: { maintenance: [{ nodeId: nodeIdForHost("de1.example.net"), startsAt: now + 60_000, endsAt: now + 3_600_000 }], nodeLoad: {} },
      fetchedAt: now,
    });
    Reflect.set(controller, "xray", { isRunning: () => true });
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, {
      status: "connected",
      busy: false,
      servers: [server("de1", "de1.example.net"), server("de2", "de2.example.net"), server("nl1", "nl1.example.net")],
      selectedServerId: "de1",
      serverLatencies: { de1: 20, de2: 60, nl1: 40 },
    });
    const selectServer = vi.spyOn(controller, "selectServer").mockResolvedValue();
    const notify = vi.fn();
    controller.on("notify", notify);

    await (Reflect.get(controller, "checkMaintenance") as () => Promise<void>).call(controller);

    expect(selectServer).toHaveBeenCalledWith("nl1");
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: "Сервер «DE1» уходит на обслуживание" }));
    expect(controller.snapshot().serverMaintenance).toEqual({ de1: now + 3_600_000 });
  });

  it("moves to the same country before maintenance, abroad when it has no other server", async () => {
    const server = (id: string, address: string, countryCode: string) => ({
      id, tag: id, name: id.toUpperCase(), countryCode, outbound: { protocol: "vless", settings: { vnext: [{ address }] } },
    });
    const controller = new AppController();
    controller.cancelLogin();
    const now = Date.now();
    const windows = ["de1.example.net", "de2.example.net"].map((host) => ({ nodeId: nodeIdForHost(host), startsAt: now + 60_000, endsAt: now + 3_600_000 }));
    Reflect.set(controller, "remoteStored", { config: { maintenance: windows, nodeLoad: {} }, fetchedAt: now });
    Reflect.set(controller, "xray", { isRunning: () => true });
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, {
      status: "connected",
      busy: false,
      servers: [server("de1", "de1.example.net", "DE"), server("de2", "de2.example.net", "DE"), server("nl1", "nl1.example.net", "NL")],
      selectedServerId: "de1",
      serverLatencies: { de1: 20, de2: 60, nl1: 40 },
    });
    const selectServer = vi.spyOn(controller, "selectServer").mockResolvedValue();
    const check = Reflect.get(controller, "checkMaintenance") as () => Promise<void>;

    await check.call(controller);
    expect(selectServer).toHaveBeenCalledWith("nl1");

    // Only de1 is under maintenance now: slower de2 wins over faster nl1 abroad.
    Reflect.set(controller, "remoteStored", { config: { maintenance: windows.slice(0, 1), nodeLoad: {} }, fetchedAt: now });
    selectServer.mockClear();
    await check.call(controller);
    expect(selectServer).toHaveBeenCalledWith("de2");
  });

  it("chooses the best server of a country and keeps one already selected", async () => {
    const server = (id: string, address: string, countryCode: string) => ({
      id, tag: id, name: id.toUpperCase(), countryCode, outbound: { protocol: "vless", settings: { vnext: [{ address }] } },
    });
    const controller = new AppController();
    controller.cancelLogin();
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, {
      servers: [server("nl1", "nl1.example.net", "NL"), server("de1", "de1.example.net", "DE"), server("de2", "de2.example.net", "DE")],
      selectedServerId: "nl1",
      serverLatencies: { nl1: 10, de1: 90, de2: 30 },
    });
    const selectServer = vi.spyOn(controller, "selectServer").mockResolvedValue();

    await controller.selectCountry("de");
    expect(selectServer).toHaveBeenCalledWith("de2");

    state.selectedServerId = "de1";
    selectServer.mockClear();
    await controller.selectCountry("DE");
    expect(selectServer).not.toHaveBeenCalled();
    await expect(controller.selectCountry("FI")).rejects.toThrow("Страна не найдена");
  });

  it("ends a declined sign-in so it can start again", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AppController();
      const put = vi.fn();
      Reflect.set(controller, "secureStore", { get: vi.fn(() => Promise.resolve(null)), put });
      Reflect.set(controller, "identity", { publicKeySpkiBase64Url: () => "public-key" });
      Reflect.set(controller, "api", {
        createChallenge: vi.fn(() => Promise.resolve({
          ok: true,
          loginToken: "login-token",
          activationUriComplete: "https://leviknet.org/activate?code=ABCD-EFGH",
          activationCode: "ABCD-EFGH",
          pollIntervalSeconds: 2,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          matchNumber: 37,
          approvalRequested: true,
          telegramUriComplete: "https://t.me.example.net/levikvpnbot?start=web_" + "x".repeat(43),
        })),
        pollStatus: vi.fn(() => Promise.resolve({ ok: true, state: "declined" })),
      });
      controller.cancelLogin();

      const challenge = await controller.beginLogin();
      expect(challenge).toMatchObject({ matchNumber: 37, approvalRequested: true, telegramUri: null });
      expect(controller.snapshot().loginPending).toBe(true);

      await vi.advanceTimersByTimeAsync(2_000);
      expect(controller.snapshot()).toMatchObject({ loginPending: false, sessionAvailable: false });
      expect(controller.snapshot().statusDetail).toContain("Вход отменён");
      expect(put).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("AppController while the Mac sleeps", () => {
  const server = (id: string, address: string, protocol = "vless") => ({
    id, tag: id, name: id.toUpperCase(), countryCode: "DE", outbound: { protocol, settings: { vnext: [{ address }] } },
  });

  it("does not move off a server before maintenance while asleep", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    const now = Date.now();
    Reflect.set(controller, "remoteStored", {
      config: { maintenance: [{ nodeId: nodeIdForHost("de1.example.net"), startsAt: now + 60_000, endsAt: now + 3_600_000 }], nodeLoad: {} },
      fetchedAt: now,
    });
    Reflect.set(controller, "xray", { isRunning: () => true, setSuspended: vi.fn() });
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, {
      status: "connected",
      busy: false,
      servers: [server("de1", "de1.example.net"), server("de2", "de2.example.net")],
      selectedServerId: "de1",
      serverLatencies: { de1: 20, de2: 60 },
    });
    const selectServer = vi.spyOn(controller, "selectServer").mockResolvedValue();
    const check = Reflect.get(controller, "checkMaintenance") as () => Promise<void>;

    controller.recordPowerEvent("suspend");
    await check.call(controller);
    expect(selectServer).not.toHaveBeenCalled();

    controller.recordPowerEvent("resume");
    await check.call(controller);
    expect(selectServer).toHaveBeenCalledWith("de2");
  });

  it("reconnects on wake a connection that failed on its own, through the server that last worked", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AppController();
      controller.cancelLogin();
      Reflect.set(controller, "xray", { isRunning: () => false, setSuspended: vi.fn() });
      Reflect.set(controller, "accessToken", "token");
      Reflect.set(controller, "lastWorkingServerId", "de1");
      const state = Reflect.get(controller, "state") as Record<string, unknown>;
      Object.assign(state, {
        status: "error",
        busy: false,
        servers: [server("de1", "de1.example.net"), server("pl1", "pl1.example.net", "hysteria2")],
        selectedServerId: "pl1",
      });
      const selectServer = vi.spyOn(controller, "selectServer").mockResolvedValue();
      const connect = vi.spyOn(controller, "connect").mockResolvedValue();

      const restore = controller.restoreAfterSystemResume();
      await vi.advanceTimersByTimeAsync(1_500);
      await restore;

      expect(selectServer).toHaveBeenCalledWith("de1");
      expect(connect).toHaveBeenCalledWith("resume");
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves an error alone when the user turned the VPN off or never got it working", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    Reflect.set(controller, "xray", { isRunning: () => false, setSuspended: vi.fn() });
    Reflect.set(controller, "accessToken", "token");
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, { status: "error", busy: false, servers: [server("de1", "de1.example.net")], selectedServerId: "de1" });
    const connect = vi.spyOn(controller, "connect").mockResolvedValue();

    await controller.restoreAfterSystemResume();

    expect(connect).not.toHaveBeenCalled();
  });

  it("does not check traffic or climb to another protocol while asleep", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    Reflect.set(controller, "xray", { isRunning: () => true, setSuspended: vi.fn(), serviceRoutes: { active: false } });
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, {
      status: "connected",
      servers: [server("de1", "de1.example.net"), server("se1", "se1.example.net", "hysteria2")],
      selectedServerId: "de1",
      serverLatencies: { de1: 20, se1: 60 },
    });
    const selectServer = vi.spyOn(controller, "selectServer").mockResolvedValue();
    controller.recordPowerEvent("suspend");

    (Reflect.get(controller, "launchTrafficCheck") as (delayMs: number, alarm?: boolean) => void).call(controller, 0, true);
    expect(Reflect.get(controller, "trafficCheck")).toBeNull();
    const climb = Reflect.get(controller, "climbProtocolLadder") as (failed: unknown, protocol: string) => Promise<void>;
    await climb.call(controller, (state.servers as unknown[])[0], "vless-tcp");
    expect(selectServer).not.toHaveBeenCalled();
  });
});

describe("AppController Smart Auto ladder", () => {
  it("connects again when the next protocol does not connect, instead of staying off", async () => {
    const server = (id: string, address: string, protocol: string) => ({
      id, tag: id, name: id.toUpperCase(), countryCode: "DE", outbound: { protocol, settings: { vnext: [{ address }] } },
    });
    const controller = new AppController();
    controller.cancelLogin();
    Reflect.set(controller, "xray", { isRunning: () => false, setSuspended: vi.fn(), serviceRoutes: { active: false } });
    Reflect.set(controller, "protocolHistory", {
      networkKey: () => null, current: () => ({ networks: [], winners: {} }), localSalt: () => "salt", update: vi.fn(),
    });
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    const servers = [server("de1", "de1.example.net", "vless"), server("pl1", "pl1.example.net", "hysteria2")];
    Object.assign(state, { status: "connected", servers, selectedServerId: "de1", serverLatencies: { de1: 20, pl1: 60 } });
    const selectServer = vi.spyOn(controller, "selectServer").mockImplementation(async (id: string) => {
      state.selectedServerId = id;
      if (id === "pl1") {
        state.status = "error";
        throw new Error("Не найден исходящий сетевой интерфейс");
      }
    });
    const connect = vi.spyOn(controller, "connect").mockResolvedValue();

    const climb = Reflect.get(controller, "climbProtocolLadder") as (failed: unknown, protocol: string) => Promise<void>;
    await climb.call(controller, servers[0], "vless-tcp");

    expect(selectServer.mock.calls.map(([id]) => id)).toEqual(["pl1", "de1"]);
    expect(connect).toHaveBeenCalledOnce();
  });
});

describe("AppController account rules", () => {
  it("checks rule changes one at a time", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    const order: string[] = [];
    let release: (() => void) | undefined;
    const now = vi.spyOn(controller as unknown as { applyAccountRulesNow: () => Promise<void> }, "applyAccountRulesNow")
      .mockImplementationOnce(() => new Promise<void>((resolve) => {
        order.push("first start");
        release = () => { order.push("first end"); resolve(); };
      }))
      .mockImplementationOnce(async () => { order.push("second"); });
    const apply = Reflect.get(controller, "applyAccountRules") as () => Promise<void>;

    const first = apply.call(controller);
    const second = apply.call(controller);
    await vi.waitFor(() => expect(release).toBeDefined());
    expect(order).toEqual(["first start"]);
    release?.();
    await Promise.all([first, second]);

    expect(order).toEqual(["first start", "first end", "second"]);
    expect(now).toHaveBeenCalledTimes(2);
  });
});

describe("AppController server pings", () => {
  it("keeps the last direct pings while the tunnel would answer them itself", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    const running = { value: true };
    Reflect.set(controller, "xray", { isRunning: () => running.value, setSuspended: vi.fn() });
    const refreshLiveLoad = vi.spyOn(controller as unknown as { refreshLiveLoad: () => Promise<void> }, "refreshLiveLoad").mockResolvedValue();
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, {
      servers: [{ id: "de1", tag: "de1", name: "DE1", countryCode: "DE", outbound: { protocol: "vless", settings: { vnext: [{ address: "192.0.2.1", port: 9 }] } } }],
      serverLatencies: { de1: 48 },
    });

    await controller.pingServers();

    expect(refreshLiveLoad).toHaveBeenCalled();
    expect(controller.snapshot().serverLatencies).toEqual({ de1: 48 });
  });
});


describe("Smart Auto full-route controller integration", () => {
  it("ranks and displays actual cascade latency, keeps endpoint refresh from overriding it and invalidates on a new network", () => {
    const controller = new AppController();
    controller.cancelLogin();
    const server = (id: string, address: string) => ({ id, tag: id, name: id, countryCode: "DE", outbound: { protocol: "vless", settings: { vnext: [{ address, port: 443 }] } } });
    const cascade = server("cascade", "moscow.example"), direct = server("direct", "de.example");
    let network = "network-one";
    Reflect.set(controller, "protocolHistory", { current: () => ({ networks: [], winners: {} }), networkKey: () => network, localSalt: () => "local-salt" });
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, { servers: [cascade, direct], serverLatencies: { cascade: 5, direct: 60 } });
    Reflect.set(controller, "endpointLatencies", { cascade: 5, direct: 60 });
    const now = Date.now();
    const observation = (medianMs: number) => ({ measuredAt: now, confidence: "measured", medianMs, jitterMs: 2, failureRate: 0, targets: 2, samples: 6, setupMs: 100, downMbps: 100, upMbps: 30 });
    Reflect.set(controller, "routeMeasurements", { cascade: observation(190), direct: observation(55) });
    Reflect.set(controller, "routeMeasurementNetwork", network);
    const key = Reflect.get(controller, "routeMeasurementKey") as (server: typeof cascade) => string;
    Reflect.set(controller, "routeMeasurementKeys", { cascade: key.call(controller, cascade), direct: key.call(controller, direct) });
    const rank = Reflect.get(controller, "rankServers") as (servers: Array<typeof cascade>) => Array<{ id: string }>;
    const display = Reflect.get(controller, "displayedRouteLatencies") as (raw: Record<string, number | null>) => Record<string, number | null>;
    expect(rank.call(controller, [cascade, direct])[0]?.id).toBe("direct");
    expect(display.call(controller, { cascade: 1, direct: 2 })).toEqual({ cascade: 190, direct: 55 });
    network = "network-two";
    expect(display.call(controller, { cascade: 1, direct: 2 })).toEqual({ cascade: 1, direct: 2 });
  });

  it("does not begin a stale session when OFF happens during the server selection write", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    const server = { id: "a", tag: "a", name: "a", countryCode: "DE", outbound: { protocol: "vless", settings: { vnext: [{ address: "de.example", port: 443 }] } } };
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    const settings = state.settings as Record<string, unknown>;
    Object.assign(settings, { automaticServer: true, gameEnabled: false });
    Object.assign(state, { status: "disconnected", servers: [server], serverLatencies: { a: 30 }, selectedServerId: "a", selectedSubscriptionId: "test", elevated: true });
    Reflect.set(controller, "profile", { profileId: "test", subscriptionId: "test", subscriptionExpiresAt: null, servers: [server], directDomains: [], proxyDomains: [], directCidrs: [] });
    Reflect.set(controller, "xray", { isRunning: () => false });
    Reflect.set(controller, "stopConnection", vi.fn(async () => {}));
    const begin = vi.fn();
    Reflect.set(controller, "telemetry", { active: false, begin });
    let release: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const follow = vi.fn(async () => await pending);
    Reflect.set(controller, "followBestServer", follow);
    const operation = controller.connect();
    await vi.waitFor(() => expect(follow).toHaveBeenCalledOnce());
    await controller.disconnect();
    release?.();
    await operation;
    expect(begin).not.toHaveBeenCalled();
  });
});


describe("Smart Auto probe cancellation boundaries", () => {
  it("aborts preflight immediately when a manual server is selected", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    const abort = new AbortController();
    Reflect.set(controller, "routeProbeAbort", abort);
    Reflect.set(controller, "xray", { isRunning: () => false });
    Reflect.set(controller, "secureStore", { put: vi.fn(async () => {}) });
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    Object.assign(state, { servers: [{ id: "manual", tag: "manual", name: "manual", countryCode: "DE", outbound: {} }] });
    const intent = Reflect.get(controller, "connectionIntent");
    await controller.selectServer("manual");
    expect(abort.signal.aborted).toBe(true);
    expect(Reflect.get(controller, "connectionIntent")).toBeGreaterThan(intent);
    expect(controller.snapshot().selectedServerId).toBe("manual");
  });

  it("invalidates effective transport measurements when settings or profile scope changes", () => {
    const controller = new AppController();
    controller.cancelLogin();
    const server = { id: "a", tag: "a", name: "a", countryCode: "DE", outbound: { protocol: "vless" } };
    const key = Reflect.get(controller, "routeMeasurementKey") as (input: typeof server) => string;
    const first = key.call(controller, server);
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    const settings = state.settings as Record<string, unknown>;
    settings.antiDpiEnabled = !settings.antiDpiEnabled;
    expect(key.call(controller, server)).not.toBe(first);
    const abort = new AbortController();
    Reflect.set(controller, "routeProbeAbort", abort);
    Reflect.set(controller, "routeMeasurements", { a: { medianMs: 50 } });
    const invalidate = Reflect.get(controller, "invalidateRouteMeasurements") as () => void;
    invalidate.call(controller);
    expect(abort.signal.aborted).toBe(true);
    expect(Reflect.get(controller, "routeMeasurements")).toEqual({});
  });
});


describe("Smart Auto hot mode controller", () => {
  it("enables the existing ordinary owner without selecting/restarting the connected server", async () => {
    const controller = new AppController(); controller.cancelLogin();
    const state = Reflect.get(controller, "state") as Record<string, unknown>;
    const settings = state.settings as Record<string, unknown>; settings.automaticServer = false;
    Object.assign(state, { status: "connected", selectedServerId: "manual" });
    const enabled = vi.fn(async () => true), refresh = vi.fn(async () => {}), start = vi.fn(), stop = vi.fn();
    Reflect.set(controller, "xray", { isRunning: () => true, start, stop,
      serviceRoutes: { automaticAvailable: true, smartAutoActive: true, setAutomaticEnabled: enabled, refreshAutomatic: refresh, mainServerId: "manual" } });
    Reflect.set(controller, "secureStore", { put: vi.fn(async () => {}) });
    Reflect.set(controller, "applyLoginItemSettings", vi.fn());
    Reflect.set(controller, "refreshLiveLoad", vi.fn(async () => {}));
    Reflect.set(controller, "recordSyncedChanges", vi.fn(async () => {}));
    Reflect.set(controller, "emitChanged", vi.fn());
    Reflect.set(controller, "telemetry", { record: vi.fn() });
    const select = vi.spyOn(controller, "selectServer").mockResolvedValue();
    await controller.selectAutomatic();
    expect(enabled).toHaveBeenCalledWith(true); expect(refresh).toHaveBeenCalledOnce();
    expect(select).not.toHaveBeenCalled(); expect(start).not.toHaveBeenCalled(); expect(stop).not.toHaveBeenCalled();
    expect(controller.snapshot().selectedServerId).toBe("manual");
  });
});

describe("Smart Auto resume control isolation", () => {
  it("preserves a live core on resume when its control API cannot answer", async () => {
    vi.useFakeTimers();
    try {
      const controller = new AppController(); controller.cancelLogin();
      const state = Reflect.get(controller, "state") as Record<string, unknown>;
      Object.assign(state, { status: "connected" });
      Reflect.set(controller, "lastConfig", {});
      const recheck = vi.fn(async () => {}), restart = vi.fn(async () => {});
      Reflect.set(controller, "xray", { isRunning: () => true, isHealthy: async () => false,
        serviceRoutes: { smartAutoActive: true, refreshAutomatic: recheck } });
      Reflect.set(controller, "telemetry", { record: vi.fn() });
      Reflect.set(controller, "startXray", restart);
      const resuming = controller.restoreAfterSystemResume();
      await vi.advanceTimersByTimeAsync(1500); await resuming;
      expect(restart).not.toHaveBeenCalled(); expect(recheck).toHaveBeenCalledOnce();
      expect(controller.snapshot().status).toBe("connected");
    } finally { vi.useRealTimers(); }
  });
});

describe("support requests and manual disconnect", () => {
  it("only sends fixed fields when another device asks for diagnostics", async () => {
    const controller = new AppController();
    const read = vi.fn(async () => "deliberately omitted log");
    Reflect.set(controller, "diskLog", { read, write: vi.fn() });
    Reflect.set(controller, "addLog", vi.fn());
    Reflect.set(controller, "lastDiagnosis", { at: Date.now(), summary: {
      verdict: "VPN_PATH_BROKEN", text: "Provider 192.0.2.1", route: "private.example",
    } });
    const link = "https://note.leviknet.org/fixture#v1.test";
    const note = vi.spyOn(supportNotes, "createSupportNote").mockResolvedValue(link);
    const keys = createReplyKey();
    try {
      const result = await controller["executeCommand"]({
        id: "fixture", command: "collect_diagnostics", replyKey: keys.replyKey, fromFamily: false,
      });
      expect(result.result).toBe("done");
      expect(openReply(keys.privateKey, result.detail ?? "")).toBe(link);
      expect(read).not.toHaveBeenCalled();
      expect(note.mock.calls[0]?.[0]).toContain("VPN_PATH_BROKEN");
      expect(note.mock.calls[0]?.[0]).not.toMatch(/192\.0\.2\.1|private\.example|deliberately omitted log/);
      await controller.createSupportReport(true);
      expect(read).toHaveBeenCalledOnce();
      expect(note.mock.calls[1]?.[0]).toContain("deliberately omitted log");
    } finally { note.mockRestore(); }
  });

  it("ignores a delayed server choice after the user disconnected", async () => {
    const controller = new AppController();
    const state = controller["state"];
    state.status = "connected";
    state.settings.automaticServer = true;
    const select = vi.spyOn(controller, "selectServer").mockResolvedValue();
    const ping = vi.spyOn(controller, "pingServers").mockImplementation(async () => { await controller.disconnect(); });
    Reflect.set(controller, "xray", { isRunning: () => true });
    Reflect.set(controller, "addLog", vi.fn());
    Reflect.set(controller, "bestServer", () => ({ id: "other" }));
    Reflect.set(controller, "stopConnection", vi.fn(async () => {}));
    const result = await controller["executeCommand"]({
      id: "fixture", command: "auto_server", replyKey: null, fromFamily: false,
    });
    expect(ping).toHaveBeenCalledOnce();
    expect(select).not.toHaveBeenCalled();
    expect(result).toEqual({ result: "failed", detail: "cancelled" });
  });

  it("cancels a live diagnostic switch before stopping the core", async () => {
    const controller = new AppController();
    const cancelManualSelection = vi.fn();
    Reflect.set(controller, "repairTarget", "other");
    Reflect.set(controller, "repairAllowed", () => true);
    Reflect.set(controller, "xray", { serviceRoutes: { cancelManualSelection } });
    Reflect.set(controller, "stopConnection", async () => {
      expect(cancelManualSelection).toHaveBeenCalledOnce();
      expect(controller["repairAllowed"]).toBeNull();
    });
    await controller.disconnect();
  });

  it("does not reconnect after the user stops a replacement waiting for the old core", async () => {
    const controller = new AppController();
    const state = controller["state"];
    state.status = "connected";
    state.servers = [{ id: "other", name: "Other", tag: "other", countryCode: "DE", outbound: { protocol: "vless" } }];
    const connect = vi.spyOn(controller, "connect").mockResolvedValue();
    Reflect.set(controller, "xray", { isRunning: () => true });
    Reflect.set(controller, "stopConnection", async () => {});
    Reflect.set(controller, "stopTunnelForReplacement", async () => {
      await Promise.resolve();
      await controller.disconnect();
    });
    await controller.selectServer("other");
    expect(connect).not.toHaveBeenCalled();
    expect(state.selectedServerId).not.toBe("other");
  });
});

describe("server latency with a running tunnel", () => {
  const item = (id: string, port: number) => ({
    id, tag: id, name: "Berlin", countryCode: "DE",
    outbound: { protocol: "vless", tag: id, settings: { address: "example.com", port } },
  });

  it("preserves direct pings across a connected profile refresh only for identical endpoints on the same network", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    const first = item("one", 443), second = item("two", 8443);
    const profile = { profileId: "original", subscriptionId: "test", subscriptionExpiresAt: null,
      servers: [first, second], directCidrs: [], directDomains: [], proxyDomains: [] };
    const previous = { one: 44, two: 77 };
    const state = Reflect.get(controller, "state");
    Object.assign(state, { servers: profile.servers, status: "connected", selectedSubscriptionId: "test", selectedServerId: first.id, serverLatencies: previous });
    Reflect.set(controller, "profile", profile);
    Reflect.set(controller, "endpointLatencies", previous);
    Reflect.set(controller, "endpointNetwork", "wifi");
    Reflect.set(controller, "refreshLiveLoad", async () => {});
    Reflect.set(controller, "reconcileFavorites", async () => {});
    Reflect.set(controller, "withSession", async () => ({ profile: {} }));
    Reflect.set(controller, "secureStore", { put: async () => {} });
    Reflect.set(controller, "xray", { isRunning: () => true });
    let network = "wifi";
    Reflect.set(controller, "protocolHistory", { networkKey: () => network });
    const decrypt = vi.spyOn(pingProfiles, "decryptTunnelProfile").mockImplementation(() => Buffer.alloc(1));
    const prepare = vi.spyOn(pingProfiles, "prepareTunnelProfile").mockImplementation(() =>
      ({ ...profile, profileId: "reissued", servers: [item("two", 9443), item("one", 443)] }));
    try {
      const reload = Reflect.get(controller, "loadTunnelProfile") as (subscription: string) => Promise<void>;
      await reload.call(controller, "test");
      expect(controller.snapshot().serverLatencies).toEqual({ one: 44 });
      network = "mobile";
      await reload.call(controller, "test");
      expect(controller.snapshot().serverLatencies).toEqual({});
    } finally { decrypt.mockRestore(); prepare.mockRestore(); }
  });

  it("fills a missing measurement through the installed route and rejects it after replacing the endpoint", async () => {
    const controller = new AppController();
    controller.cancelLogin();
    const first = item("one", 443), second = item("two", 8443);
    const servers = [first, second];
    const config = pingRoutes.withServiceRoutes({
      dns: { servers: ["1.1.1.1"] }, routing: { rules: [] }, outbounds: [first.outbound], inbounds: [],
    }, {
      policy: undefined, selected: first, servers, automaticServer: false, directTag: "direct", prepareOutbound: (server) => server.outbound,
    });
    const auth = pingRoutes.compiledServiceRoutes(config)?.auth;
    expect(auth).toBeDefined();
    const state = Reflect.get(controller, "state");
    Object.assign(state, { servers, status: "connected", selectedServerId: first.id, serverLatencies: { two: 37 } });
    Reflect.set(controller, "profile", { subscriptionId: "test", servers });
    Reflect.set(controller, "lastConfig", config);
    Reflect.set(controller, "installedMainSources", new WeakMap([[config, new Map(servers.map((server) => [server.id, pingSourceKey(server)]))]]));
    Reflect.set(controller, "refreshLiveLoad", async () => {});
    let network = "wifi";
    Reflect.set(controller, "protocolHistory", { networkKey: () => network });
    Reflect.set(controller, "xray", {
      isRunning: () => true,
      serviceRoutes: { authentication: auth, mainServerId: first.id, selectableMainIds: ["one", "two"], canSelectMain: () => true },
    });
    const open = vi.spyOn(livePingProbes, "openExistingRouteProbe").mockResolvedValue({
      latency: async () => ({ values: [49, 51, 56], setupMs: 200, failed: 0 }), close: async () => {}, transfer: vi.fn(),
    });
    try {
      await controller.pingServers(true);
      expect(open).toHaveBeenCalledOnce();
      expect(controller.snapshot().serverLatencies).toEqual({ one: 51, two: 37 });
      expect(state.serverLatencies).toEqual({ two: 37 });
      network = "mobile";
      expect(controller.snapshot().serverLatencies.one).toBeUndefined();
      network = "wifi";
      state.servers = [item("one", 9443), second];
      expect(controller.snapshot().serverLatencies.one).toBeUndefined();
    } finally { open.mockRestore(); }
  });
});
