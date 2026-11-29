import { EventEmitter } from "node:events";
import { app } from "electron";
import { autoUpdater } from "electron-updater";
import type { UpdateInfo } from "electron-updater";
import type { DesktopUpdateChannel } from "../../desktop-core/shared/contracts";
import { resolveDesktopLocale, type DesktopLocale } from "../../desktop-core/shared/locale";
import { nativeMessages } from "../../desktop-core/shared/nativeLocale";
import type { AppSnapshot } from "../../shared/contracts";
import { serviceEndpoints } from "../platform/serviceEndpoints";
import { releaseDecision, type ManagedRelease } from "./releaseControl";
import {
  cleanupPreparedMacUpdate,
  launchMacUpdateInstaller,
  prepareMacUpdate,
  verifyDownloadedUpdate,
} from "./macUpdateInstaller";
import type { DownloadedMacUpdate, PreparedMacUpdate } from "./macUpdateInstaller";

const STABLE_PATH = "/downloads/macos/stable";
const PRIMARY_FEED = `https://leviknet.org${STABLE_PATH}`;
const CHANNEL_FILE = "latest-mac.yml";

type UpdateSnapshot = AppSnapshot["update"];

interface AppUpdaterEvents {
  changed: [snapshot: UpdateSnapshot];
  available: [version: string];
}

const PERIODIC_CHECK_MS = 4 * 60 * 60_000;

export class AppUpdater extends EventEmitter<AppUpdaterEvents> {
  private get locale(): DesktopLocale { return this.getLocale(); }
  private get copy() { return nativeMessages(this.locale).update; }
  private readonly updateUrlOverride = process.env.LEVIK_UPDATE_URL;
  private checking: Promise<void> | null = null;
  private checkingManaged = false;
  private feed = PRIMARY_FEED;
  private periodicTimer: ReturnType<typeof setInterval> | null = null;
  private state: UpdateSnapshot = { status: "idle", version: null, progress: null, message: null };
  private availableInfo: UpdateInfo | null = null;
  private downloadedUpdate: DownloadedMacUpdate | null = null;

  constructor(
    private readonly installationId?: () => string,
    private readonly getLocale = (): DesktopLocale => resolveDesktopLocale(app.getPreferredSystemLanguages?.() ?? []),
    private readonly getChannel = (): DesktopUpdateChannel => "stable",
  ) {
    super();
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;
    if (this.updateUrlOverride) autoUpdater.setFeedURL({ provider: "generic", url: this.updateUrlOverride });
    autoUpdater.on("checking-for-update", () => this.patch({ status: "checking", message: this.copy.checking }));
    autoUpdater.on("update-available", (info) => {
      if (this.checkingManaged || ["downloading", "downloaded", "installing"].includes(this.state.status)) return;
      this.showAvailable(info, null);
    });
    autoUpdater.on("update-not-available", () => { if (!this.checkingManaged) this.showUpToDate(); });
    autoUpdater.on("download-progress", (progress) => this.patch({ status: "downloading", progress: Math.round(progress.percent), message: this.copy.downloading }));
    autoUpdater.on("error", (error) => {
      if (!this.checking) this.patch({ status: "error", progress: null, message: safeUpdateError(error, this.locale) });
    });
  }

  startPeriodicChecks(): void {
    if (this.periodicTimer) return;
    this.periodicTimer = setInterval(() => void this.check(true), PERIODIC_CHECK_MS);
    this.periodicTimer.unref();
  }

  snapshot(): UpdateSnapshot {
    return { ...this.state };
  }

  async check(silent = false): Promise<void> {
    if (!app.isPackaged) {
      if (!silent) this.patch({ status: "upToDate", version: app.getVersion(), progress: null, message: this.copy.packagedOnly });
      return;
    }
    if (["downloading", "downloaded", "installing"].includes(this.state.status)) return;
    this.checking ??= this.checkFeeds(silent).finally(() => { this.checking = null; });
    return this.checking;
  }

  canChangeChannel(): boolean {
    return !this.checking && !this.state.required && !["checking", "downloading", "downloaded", "installing"].includes(this.state.status);
  }

  async checkNewChannel(): Promise<void> {
    if (!this.canChangeChannel()) return;
    this.patch({ status: "idle", version: null, progress: null, message: null, releaseTitle: null, releaseNotes: null });
    await this.check();
  }

  private async checkFeeds(silent: boolean): Promise<void> {
    const endpoints = serviceEndpoints();
    const mirrors = this.updateUrlOverride ? [] : endpoints.updateOrigins ?? [];
    const channel = this.getChannel();
    if (!this.updateUrlOverride && (endpoints.desktopReleaseControl || channel === "beta") && await this.checkManagedRelease(mirrors, channel)) return;
    const feeds = mirrors.length ? await reachableFeeds(mirrors, STABLE_PATH) : [];
    let error: unknown;
    for (const feed of feeds.length ? feeds : [PRIMARY_FEED]) {
      this.setFeed(feed);
      try {
        await autoUpdater.checkForUpdates();
        return;
      } catch (failed) {
        error = failed;
      }
    }
    if (!silent || this.state.status === "checking") {
      this.patch({ status: "error", progress: null, message: safeUpdateError(error, this.locale) });
    }
  }

  private async checkManagedRelease(mirrors: readonly string[], channel: DesktopUpdateChannel): Promise<boolean> {
    this.checkingManaged = true;
    this.patch({ status: "checking", message: this.copy.checking });
    try {
      const decision = await releaseDecision(app.getVersion(), this.installationId?.(), this.locale, channel);
      if (!decision.configured) {
        if (channel === "stable" && !this.state.required) return false;
        if (this.state.required) this.patch({ status: "error", progress: null, message: this.copy.policyUnavailable });
        else this.showUpToDate(this.copy.noUpdateForDevice);
        return true;
      }
      const release = decision.update;
      if (!release) {
        this.showUpToDate(this.copy.noUpdateForDevice);
        return true;
      }
      if (release.required) this.patch({ version: release.version, required: true, releaseTitle: release.title, releaseNotes: release.notes });
      for (const feed of await reachableFeeds(mirrors, release.feedPath)) {
        try {
          this.setFeed(feed);
          const result = await autoUpdater.checkForUpdates();
          if (!result || result.updateInfo.version !== release.version) continue;
          if (result.isUpdateAvailable) this.showAvailable(result.updateInfo, release);
          else this.showUpToDate();
          return true;
        } catch { /* Try the next approved feed. */ }
      }
      this.patch({ status: "error", version: release.version, progress: null, message: this.copy.filesMissing, required: release.required });
      return true;
    } catch {
      this.patch({ status: "error", progress: null, message: this.copy.policyUnavailable });
      return true;
    } finally {
      this.checkingManaged = false;
    }
  }

  private setFeed(url: string): void {
    if (this.updateUrlOverride || url === this.feed) return;
    autoUpdater.setFeedURL({ provider: "generic", url });
    this.feed = url;
  }

  private showUpToDate(message = this.copy.upToDate): void {
    this.availableInfo = null;
    this.downloadedUpdate = null;
    this.patch({ status: "upToDate", version: app.getVersion(), progress: null, message, required: false, releaseTitle: null, releaseNotes: null });
  }

  private showAvailable(info: UpdateInfo, release: ManagedRelease | null): void {
    this.availableInfo = info;
    this.downloadedUpdate = null;
    const { version } = info;
    this.patch({ status: "available", version, progress: 0, message: this.copy.available(version),
      required: release?.required ?? false, releaseTitle: release?.title ?? null, releaseNotes: release?.notes ?? null });
    this.emit("available", version);
  }

  async download(): Promise<void> {
    const info = this.availableInfo;
    if (this.state.status !== "available" || !info) throw new Error(this.copy.checkFirst);
    this.patch({ status: "downloading", progress: 0, message: this.copy.downloading });
    try {
      const paths = await autoUpdater.downloadUpdate();
      this.patch({ status: "downloading", progress: 100, message: this.copy.verifyingUpdate });
      this.downloadedUpdate = await verifyDownloadedUpdate(paths, info);
      this.patch({ status: "downloaded", version: info.version, progress: 100, message: this.copy.downloaded });
    } catch (error) {
      this.downloadedUpdate = null;
      this.patch({ status: "error", progress: null, message: safeUpdateError(error, this.locale) });
      throw error;
    }
  }

  async install(prepare: () => Promise<void>, beforeQuit: () => void): Promise<void> {
    const downloaded = this.downloadedUpdate;
    if (this.state.status !== "downloaded" || !downloaded) throw new Error(this.copy.notDownloaded);
    let preparedUpdate: PreparedMacUpdate | null = null;
    let handedOff = false;
    this.patch({ status: "installing", progress: 100, message: this.copy.verifyingApp });
    try {
      preparedUpdate = await prepareMacUpdate(downloaded);
      this.patch({ status: "installing", progress: 100, message: this.copy.preparingInstall });
      await prepare();
      await launchMacUpdateInstaller(preparedUpdate);
      handedOff = true;
      beforeQuit();
      app.quit();
    } catch (error) {
      if (preparedUpdate && !handedOff) {
        try {
          await cleanupPreparedMacUpdate(preparedUpdate);
        } catch (cleanupError) {
          console.error("Failed to clean prepared macOS update staging", cleanupError);
        }
      }
      this.patch({ status: "downloaded", progress: 100, message: `${this.copy.installFailed}: ${safeUpdateError(error, this.locale)}` });
      throw error;
    }
  }

  private patch(patch: Partial<UpdateSnapshot>): void {
    this.state = { ...this.state, ...patch };
    this.emit("changed", this.snapshot());
  }
}

/** Probe the approved metadata paths together; redirect targets follow the stable download service. */
async function reachableFeeds(origins: readonly string[], path: string): Promise<string[]> {
  const feeds = [...new Set(["https://leviknet.org", ...origins])].map((origin) => `${origin}${path}`);
  const signal = AbortSignal.timeout(4_500);
  const reachable = await Promise.all(feeds.map(async (feed) => {
    try {
      const response = await fetch(`${feed}/${CHANNEL_FILE}`, { credentials: "omit", cache: "no-store", signal });
      void response.body?.cancel().catch(() => {});
      return response.status === 200 && !response.headers.get("content-type")?.toLowerCase().includes("text/html");
    } catch {
      return false;
    }
  }));
  return feeds.filter((_, index) => reachable[index]);
}

function safeUpdateError(error: unknown, locale: DesktopLocale): string {
  const copy = nativeMessages(locale).update;
  const message = error instanceof Error ? error.message : "";
  if (/\b404\b|ERR_UPDATER_CHANNEL_FILE_NOT_FOUND/.test(message)) {
    return copy.notPublished;
  }
  if (/ENOTFOUND|ETIMEDOUT|ECONNREFUSED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED/.test(message)) {
    return copy.networkFailure;
  }
  return copy.failed;
}
