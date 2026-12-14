import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type UpdateListener = (...args: unknown[]) => void;

const updaterMock = vi.hoisted(() => {
  const listeners = new Map<string, UpdateListener[]>();
  const autoUpdater = {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowPrerelease: true,
    setFeedURL: vi.fn(),
    checkForUpdates: vi.fn(async (): Promise<{
      isUpdateAvailable: boolean; updateInfo: { version: string; files: { url: string; sha512: string }[] };
    } | null> => null),
    downloadUpdate: vi.fn(async () => ["update.zip"]),
    on: vi.fn((event: string, listener: UpdateListener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return autoUpdater;
    }),
  };
  return {
    autoUpdater,
    emit(event: string, ...args: unknown[]) {
      for (const listener of listeners.get(event) ?? []) listener(...args);
    },
    reset() {
      listeners.clear();
      autoUpdater.setFeedURL.mockClear();
      autoUpdater.checkForUpdates.mockClear();
      autoUpdater.downloadUpdate.mockClear();
      autoUpdater.on.mockClear();
      autoUpdater.downloadUpdate.mockResolvedValue(["/tmp/LevikVPN-macOS-1.2.8-arm64.zip"]);
    },
  };
});

const appMock = vi.hoisted(() => ({ quit: vi.fn() }));
const installerMock = vi.hoisted(() => ({
  verifyDownloadedUpdate: vi.fn(async (_paths: string[], info: { version: string }) => ({ archivePath: "/tmp/LevikVPN-macOS-1.2.8-arm64.zip", version: info.version, sha512: "checksum" })),
  prepareMacUpdate: vi.fn(async () => undefined),
  launchMacUpdateInstaller: vi.fn(async () => undefined),
}));

const systemLanguages = vi.hoisted(() => vi.fn(() => ["ru-RU"]));

vi.mock("electron", () => ({
  app: { isPackaged: true, getPreferredSystemLanguages: systemLanguages, getVersion: () => "1.2.7", quit: appMock.quit },
}));

vi.mock("electron-updater", () => ({ autoUpdater: updaterMock.autoUpdater }));
vi.mock("../src/main/update/macUpdateInstaller", () => installerMock);

import { AppUpdater } from "../src/main/update/appUpdater";
import { useEndpointsDocument } from "../src/main/platform/serviceEndpoints";

afterEach(() => {
  useEndpointsDocument(null);
  vi.unstubAllGlobals();
});

describe("macOS OTA updater", () => {
  beforeEach(() => {
    delete process.env.LEVIK_UPDATE_URL;
    updaterMock.reset();
    systemLanguages.mockReturnValue(["ru-RU"]);
    appMock.quit.mockClear();
    vi.clearAllMocks();
  });

  it("reads only the target version's notes and clears them for a release with no description", () => {
    const updater = new AppUpdater();
    updaterMock.emit("update-available", { version: "1.2.8", releaseNotes: [
      { version: "1.2.7", note: "Old release" }, { version: "1.2.8", note: "  Fixed routing  " },
    ] });
    expect(updater.snapshot().releaseNotes).toBe("Fixed routing");
    updaterMock.emit("update-available", { version: "1.2.9", releaseNotes: "  " });
    expect(updater.snapshot().releaseNotes).toBeNull();
  });

  it("explains an unpublished release without exposing the raw HTTP response", () => {
    const updater = new AppUpdater();
    updaterMock.emit("error", new Error('Cannot find channel: HttpError: 404 GET https://example.com/latest-mac.yml'));
    expect(updater.snapshot().message).toBe("Обновления пока не опубликованы");
  });

  it("does not expose response details for unknown update failures", () => {
    const updater = new AppUpdater();
    updaterMock.emit("error", new Error("Invalid response with private diagnostic details"));
    expect(updater.snapshot().message).toBe("Не удалось выполнить обновление. Повторите попытку позже.");
  });

  it("uses only the configured update mirror when the primary feed is blocked", async () => {
    useEndpointsDocument({
      sequence: 2, apiOrigins: ["https://account.example"], webOrigin: "https://leviknet.org",
      configUrls: [], updateOrigins: ["https://mirror.example"],
    });
    const probe = vi.fn(async (url: string) => {
      if (new URL(url).hostname === "mirror.example") return new Response("update metadata", { status: 200 });
      return new Response("blocked", { status: 200, headers: { "Content-Type": "text/html" } });
    });
    vi.stubGlobal("fetch", probe);
    const updater = new AppUpdater();

    await Promise.all([updater.check(), updater.check()]);

    expect(probe).toHaveBeenCalledTimes(2);
    expect(updaterMock.autoUpdater.setFeedURL).toHaveBeenCalledExactlyOnceWith({
      provider: "generic",
      url: "https://mirror.example/downloads/macos/stable",
    });
    expect(updaterMock.autoUpdater.checkForUpdates).toHaveBeenCalledOnce();
  });

  it.each(["legacy", "withheld", "unreachable"] as const)("distinguishes managed release state %s", async (outcome) => {
    useEndpointsDocument({
      sequence: 2, apiOrigins: ["https://api.example"], webOrigin: "https://leviknet.org",
      configUrls: [], desktopReleaseControl: true,
    });
    const installationId = "a".repeat(64);
    const request = vi.fn(async (url: URL, init?: RequestInit) => {
      expect(url.pathname).toBe("/api/desktop/v1/update");
      expect(url.searchParams.get("platform")).toBe("macos");
      expect(url.searchParams.get("version")).toBe("1.2.7");
      expect(init?.headers).toMatchObject({ "X-Levik-Update-Id": installationId });
      if (outcome === "unreachable") throw new Error("blocked");
      return Response.json({ ok: true, configured: outcome === "withheld", update: null });
    });
    vi.stubGlobal("fetch", request);
    const updater = new AppUpdater(() => installationId);

    await updater.check();

    if (outcome === "legacy") expect(updaterMock.autoUpdater.checkForUpdates).toHaveBeenCalledOnce();
    else expect(updaterMock.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    if (outcome === "withheld") expect(updater.snapshot().status).toBe("upToDate");
    if (outcome === "unreachable") expect(updater.snapshot().status).toBe("error");
  });

  it.each([
    { locale: "ru-RU", mismatch: false }, { locale: "en-US", mismatch: false }, { locale: "en-US", mismatch: true },
  ])("validates and localizes a managed release ($locale, mismatch: $mismatch)", async ({ locale, mismatch }) => {
    systemLanguages.mockReturnValue([locale]);
    const feedPath = "/downloads/macos/stable/v1.2.8";
    useEndpointsDocument({
      sequence: 2, apiOrigins: ["https://api.example"], webOrigin: "https://leviknet.org",
      configUrls: [], desktopReleaseControl: true,
    });
    const updateInfo = { version: "1.2.8", releaseNotes: "Feed text", files: [{ url: "update", sha512: "expected" }] };
    vi.stubGlobal("fetch", vi.fn(async (input: URL | string) => {
      const url = new URL(input);
      if (url.pathname === "/api/desktop/v1/update") return Response.json({
        ok: true, configured: true, update: {
          version: "1.2.8", minSupportedVersion: "1.2.8", forceUpdate: false, feedPath,
          titleRu: "Обновление", changelogRu: "Исправлено подключение",
          titleEn: "Update", changelogEn: "Fixed the connection",
        },
      });
      expect(url.pathname).toContain(feedPath);
      return new Response(url.pathname.endsWith(".sig") ? "valid-fixture" : JSON.stringify(updateInfo));
    }));
    updaterMock.autoUpdater.checkForUpdates.mockImplementationOnce(async () => {
      updaterMock.emit("update-available", updateInfo);
      return { isUpdateAvailable: true, updateInfo: mismatch ? { ...updateInfo, version: "1.2.9" } : updateInfo };
    });
    const updater = new AppUpdater(() => "a".repeat(64));
    const available = vi.fn();
    updater.on("available", available);

    await updater.check();

    expect(updaterMock.autoUpdater.setFeedURL).toHaveBeenCalledWith({
      provider: "generic", url: `https://leviknet.org${feedPath}`,
    });
    expect(updater.snapshot().status).toBe(mismatch ? "error" : "available");
    expect(available).toHaveBeenCalledTimes(mismatch ? 0 : 1);
    if (!mismatch) {
      const english = locale === "en-US";
      expect(updater.snapshot()).toMatchObject({
        required: true,
        message: english ? "Version 1.2.8 is available" : "Доступна версия 1.2.8",
        releaseTitle: english ? "Update" : "Обновление",
        releaseNotes: english ? "Fixed the connection" : "Исправлено подключение",
      });
    }
  });

  it("requires explicit download and prepares the app before installation", async () => {
    const updater = new AppUpdater();
    expect(updaterMock.autoUpdater.autoDownload).toBe(false);
    expect(updaterMock.autoUpdater.autoInstallOnAppQuit).toBe(false);
    expect(updaterMock.autoUpdater.setFeedURL).not.toHaveBeenCalled();

    const info = { version: "1.2.8", releaseNotes: "Improved search", files: [{ url: "LevikVPN-macOS-1.2.8-arm64.zip", sha512: "checksum" }] };
    updaterMock.emit("update-available", info);
    expect(updater.snapshot()).toEqual(expect.objectContaining({ status: "available", version: "1.2.8" }));

    updaterMock.autoUpdater.downloadUpdate.mockImplementationOnce(async () => {
      updaterMock.emit("download-progress", { percent: 47 });
      updaterMock.emit("update-downloaded", info);
      return ["/tmp/LevikVPN-macOS-1.2.8-arm64.zip"];
    });
    await updater.download();
    expect(updater.snapshot()).toEqual(expect.objectContaining({ status: "downloaded", releaseNotes: "Improved search", progress: 100 }));
    expect(installerMock.verifyDownloadedUpdate).toHaveBeenCalledWith(["/tmp/LevikVPN-macOS-1.2.8-arm64.zip"], info);

    const prepare = vi.fn(async () => undefined);
    const beforeQuit = vi.fn();
    await updater.install(prepare, beforeQuit);
    expect(prepare).toHaveBeenCalledOnce();
    expect(installerMock.prepareMacUpdate).toHaveBeenCalledOnce();
    expect(installerMock.launchMacUpdateInstaller).toHaveBeenCalledOnce();
    expect(beforeQuit).toHaveBeenCalledOnce();
    expect(appMock.quit).toHaveBeenCalledOnce();
  });

  it("does not offer a downloaded archive that fails manifest verification", async () => {
    const updater = new AppUpdater();
    updaterMock.emit("update-available", { version: "1.2.8", files: [] });
    installerMock.verifyDownloadedUpdate.mockRejectedValueOnce(new Error("Контрольная сумма обновления не совпадает"));
    await expect(updater.download()).rejects.toThrow("Контрольная сумма");
    expect(updater.snapshot()).toEqual(expect.objectContaining({ status: "error", progress: null }));
  });

  it("keeps the downloaded update available when authorization is cancelled", async () => {
    const updater = new AppUpdater();
    updaterMock.emit("update-available", { version: "1.2.8", files: [] });
    await updater.download();
    installerMock.launchMacUpdateInstaller.mockRejectedValueOnce(new Error("authorization cancelled"));
    await expect(updater.install(async () => undefined, vi.fn())).rejects.toThrow("authorization cancelled");
    expect(updater.snapshot()).toEqual(expect.objectContaining({ status: "downloaded", progress: 100 }));
    expect(appMock.quit).not.toHaveBeenCalled();
  });

  it("does not request privileged installation when update preflight fails", async () => {
    const updater = new AppUpdater();
    updaterMock.emit("update-available", { version: "1.2.8", files: [] });
    await updater.download();
    installerMock.prepareMacUpdate.mockRejectedValueOnce(new Error("invalid archive"));

    await expect(updater.install(async () => undefined, vi.fn())).rejects.toThrow("invalid archive");
    expect(installerMock.launchMacUpdateInstaller).not.toHaveBeenCalled();
    expect(updater.snapshot()).toEqual(expect.objectContaining({ status: "downloaded", progress: 100 }));
  });
});
