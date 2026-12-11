import { app, BrowserWindow, dialog, Menu, nativeImage, Notification, powerMonitor, Tray } from "electron";
import { join } from "node:path";
import { DESKTOP_LOCALE_ARGUMENT, preferredDesktopLocale, resolveDesktopLocale } from "../desktop-core/shared/locale";
import type { DesktopLocale } from "../desktop-core/shared/locale";
import type { AppSnapshot, AppTab, ConnectionStatus } from "../shared/contracts";
import { AppController } from "./appController";
import { openCabinet, registerIpc } from "./ipc";
import { macHelper } from "./macos/helperClient";
import { nativeMessages } from "./nativeLocale";
import { DEEP_LINK_SCHEME, parseDeepLink } from "./platform/links";
import type { AppNotice } from "./platform/notices";
import { runReleaseChecks } from "./releaseChecks";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let controller: AppController | null = null;
let quitting = false;
let lastTrayKey = "";
let started = false;
let locale: DesktopLocale = "ru";
let copy = nativeMessages(locale);
/** A levik:// link that arrived before the window was ready. */
let pendingLink: AppTab | null = null;

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();

app.on("second-instance", () => showWindow());

// macOS delivers levik:// links as an event, also the one that launched the app,
// so the listener is registered before "ready".
app.on("open-url", (event, url) => {
  event.preventDefault();
  const tab = parseDeepLink(url);
  if (tab) openLink(tab);
});

app.whenReady().then(async () => {
  locale = resolveDesktopLocale(app.getPreferredSystemLanguages());
  copy = nativeMessages(locale);
  macHelper.setLocale(locale);
  // Installed builds only: a development run would register the Electron binary instead.
  if (app.isPackaged) app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
  updateApplicationMenu();
  controller = new AppController(locale);
  mainWindow = createWindow();
  registerIpc(controller, mainWindow, () => controller?.uiLocale() ?? locale);
  controller.on("changed", updateTray);
  controller.on("updateInstalling", () => { quitting = true; });
  controller.on("notify", showNotice);
  powerMonitor.on("suspend", () => controller?.recordPowerEvent("suspend"));
  powerMonitor.on("resume", () => {
    controller?.recordPowerEvent("resume");
    void controller?.restoreAfterSystemResume();
  });
  powerMonitor.on("unlock-screen", () => void controller?.restoreAfterSystemResume());
  await controller.initialize();
  updateTray(controller.snapshot());
  mainWindow.show();
  started = true;
  if (app.isPackaged && !app.getPath("exe").startsWith("/Applications/")) {
    void dialog.showMessageBox(mainWindow, {
      type: "info",
      message: copy.dialogs.moveApp,
      detail: copy.dialogs.moveAppDetail,
    });
  }
  if (pendingLink) {
    const tab = pendingLink;
    pendingLink = null;
    // The renderer listens for navigation once its page has loaded.
    if (mainWindow.webContents.isLoading()) mainWindow.webContents.once("did-finish-load", () => openLink(tab));
    else openLink(tab);
  }
  if (process.argv.includes('--release-checks')) void runReleaseChecks(controller);
  else if (process.argv.includes('--release-dns-checks')) void runReleaseChecks(controller, true);
}).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error("Levik VPN startup failed", message);
  dialog.showErrorBox(copy.dialogs.startFailed, message);
  app.quit();
});

app.on("activate", () => showWindow());

app.on("before-quit", (event) => {
  if (quitting || !controller) return;
  event.preventDefault();
  quitting = true;
  if (controller.hasUpdateReadyOnQuit()) {
    void controller.installUpdate().catch(() => {
      quitting = false;
      showWindow();
      dialog.showErrorBox(copy.dialogs.updateFailed, copy.dialogs.updateFailedDetail);
    });
    return;
  }
  void controller.shutdown().then(() => app.quit()).catch(() => {
    quitting = false;
    showWindow();
    dialog.showErrorBox(copy.dialogs.protectionFailed, copy.dialogs.protectionFailedDetail);
  });
});

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 460,
    height: 800,
    minWidth: 400,
    minHeight: 620,
    show: false,
    backgroundColor: "#07101f",
    title: "Levik VPN",
    icon: applicationIconPath(),
    autoHideMenuBar: true,
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 18 },
    webPreferences: {
      preload: join(__dirname, "..", "preload.js"),
      additionalArguments: [DESKTOP_LOCALE_ARGUMENT + locale],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged,
    },
  });
  window.loadFile(join(__dirname, "..", "renderer", "index.html"));
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    if (controller?.snapshot().settings.closeToTray ?? true) window.hide();
    else requestQuit();
  });
  window.on("focus", () => controller?.returnedFromCabinet());
  window.on("show", refreshTrayMenu);
  window.on("hide", refreshTrayMenu);
  return window;
}

function createTray(): void {
  if (tray || controller?.snapshot().settings.showTrayIcon === false) return;
  const icon = trayIcon("disconnected");
  if (icon.isEmpty()) {
    console.error("Levik VPN tray icon is unavailable; continuing without tray");
    return;
  }
  tray = new Tray(icon);
  tray.setToolTip(`Levik VPN — ${copy.menu.status.disconnected}`);
  tray.on("click", () => toggleWindow());
  updateTray(controller?.snapshot());
}

function updateApplicationMenu(): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [{ role: "about" }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { label: copy.menu.quitApp, accelerator: "Command+Q", click: requestQuit }] },
    { label: copy.menu.edit, submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: copy.menu.window, submenu: [{ role: "minimize" }, { label: copy.menu.show, click: showWindow }] },
  ]));
}

function updateTray(snapshot?: AppSnapshot): void {
  const systemLocale = resolveDesktopLocale(app.getPreferredSystemLanguages?.() ?? []);
  const nextLocale = preferredDesktopLocale(snapshot?.settings.language, systemLocale);
  if (nextLocale !== locale) {
    locale = nextLocale;
    copy = nativeMessages(locale);
    macHelper.setLocale(locale);
    updateApplicationMenu();
  }
  if (snapshot?.settings.showTrayIcon === false) {
    tray?.destroy();
    tray = null;
    lastTrayKey = "";
    return;
  }
  if (!tray) {
    createTray();
    return;
  }
  const status = snapshot?.status ?? "disconnected";
  const server = snapshot?.servers.find((item) => item.id === snapshot.selectedServerId);
  const favorites = new Set(snapshot?.settings.favoriteServerIds ?? []);
  const countries = [...new Set((snapshot?.servers ?? []).filter((item) => favorites.has(item.id))
    .map((item) => item.countryCode.toUpperCase()).filter((code) => /^[A-Z]{2}$/.test(code)))];
  const available = snapshot?.sessionAvailable === true && !snapshot.guest && !snapshot.update.required;
  const key = JSON.stringify([locale, status, server?.id, snapshot?.settings.routingMode, countries, available, snapshot?.pauseUntil]);
  if (key === lastTrayKey) return;
  lastTrayKey = key;
  tray.setImage(trayIcon(status));
  const statusText = copy.menu.status[status];
  tray.setToolTip(`Levik VPN — ${statusText}${server ? ` · ${server.name}` : ""}`);
  const transitional = ["connecting", "reconnecting", "disconnecting"].includes(status);
  const actions: Electron.MenuItemConstructorOptions[] = [];
  if (available && snapshot) {
    if (snapshot.pauseUntil) {
      const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(snapshot.pauseUntil);
      actions.push({ label: copy.menu.pauseUntil(time), enabled: false });
    } else if (status === "connected") {
      actions.push({
        label: copy.menu.pause,
        submenu: ([15, 60] as const).map((minutes) => ({
          label: minutes === 15 ? copy.menu.pause15 : copy.menu.pause60,
          click: () => runTrayAction(() => controller?.pauseVpn(minutes)),
        })),
      });
    }
    const labels = new Intl.DisplayNames([locale], { type: "region" });
    if (countries.length) {
      actions.push({
        label: copy.menu.favorites,
        enabled: !transitional,
        submenu: countries.map((country) => ({
          label: labels.of(country) ?? country,
          click: () => runTrayAction(() => controller?.chooseCountry(country)),
        })),
      });
    }
    const modes = ["global", "bypassRu", "blockedOnly"] as const;
    actions.push({
      label: copy.menu.mode,
      enabled: !transitional,
      submenu: modes.map((routingMode) => ({
        label: copy.menu.modes[routingMode], type: "radio", checked: snapshot.settings.routingMode === routingMode,
        click: () => runTrayAction(() => controller?.updateSettings({ routingMode })),
      })),
    });
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: mainWindow?.isVisible() ? copy.menu.hide : copy.menu.show, click: () => toggleWindow() },
    { type: "separator" },
    { label: copy.menu.connect, enabled: !transitional && status !== "connected", click: () => void controller?.connect() },
    { label: copy.menu.disconnect, enabled: status === "connected" || status === "error", click: () => {
      void controller?.disconnect().catch(() => {
        showWindow();
        dialog.showErrorBox(copy.dialogs.disconnectFailed, copy.dialogs.disconnectFailedDetail);
      });
    } },
    { type: "separator" },
    ...actions,
    { label: copy.menu.rules, click: () => void (controller ? openCabinet(controller, "/dashboard/rules") : Promise.resolve()).catch(() => showWindow()) },
    { type: "separator" },
    { label: copy.menu.quit, click: requestQuit },
  ]));
}

function runTrayAction(operation: () => Promise<unknown> | undefined): void {
  void operation()?.catch((error: unknown) => {
    showWindow();
    dialog.showErrorBox(copy.dialogs.actionFailed, error instanceof Error ? error.message : copy.dialogs.actionFailedDetail);
  });
}

function trayIcon(status: ConnectionStatus): Electron.NativeImage {
  const tone = status === "connected" ? "connected" : "disconnected";
  const statusIcon = nativeImage.createFromPath(join(__dirname, "..", "assets", `tray-${tone}.png`));
  if (!statusIcon.isEmpty()) {
    statusIcon.setTemplateImage(tone === "disconnected");
    return statusIcon;
  }
  return nativeImage.createFromPath(applicationIconPath()).resize({ width: 16, height: 16 });
}

function applicationIconPath(): string {
  return join(__dirname, "..", "assets", "icon.png");
}

function openLink(tab: AppTab): void {
  if (!controller || !mainWindow || !started) {
    pendingLink = tab;
    return;
  }
  showWindow();
  controller.handleDeepLink(tab);
}

function showNotice(notice: AppNotice): void {
  if (!Notification.isSupported()) return;
  const notification = new Notification({ title: notice.title, body: notice.body });
  notification.on("click", () => {
    const cabinet = notice.cabinet;
    if (cabinet && controller) void openCabinet(controller, cabinet).catch(() => openLink(notice.tab));
    else openLink(notice.tab);
  });
  notification.show();
}

function showWindow(): void {
  if (!mainWindow) return;
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isVisible()) mainWindow.hide();
  else showWindow();
}

function refreshTrayMenu(): void {
  lastTrayKey = "";
  updateTray(controller?.snapshot());
}

function requestQuit(): void {
  if (!quitting) app.quit();
}
