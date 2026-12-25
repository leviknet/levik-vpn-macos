import { PersonalIpPanel } from "../desktop-core/renderer/personalIp";
import { dashboard, desktopNav, effectiveTheme, quickDialog, type QuickDialog, type ServerChoice } from "../desktop-core/renderer/desktopUI";
import { glyph } from "../desktop-core/renderer/glyph";
import { syncConnectionDial } from "../desktop-core/renderer/connectionDial";
import { DesktopHelp } from "../desktop-core/renderer/desktopHelp";
import { accessCard, subscriptionLabel } from "../desktop-core/renderer/access";
import { accessView } from "../desktop-core/shared/access";
import { ServerCatalog } from "../desktop-core/renderer/servers";
import { serverSwitchLabel, hotSwitchMessages, renderHotSwitchNotice } from "../desktop-core/renderer/serverSwitchUi";
import { preferredDesktopLocale } from "../desktop-core/shared/locale";
import { loadingSkeleton } from "../desktop-core/renderer/loading";
import { releaseNotesMarkup } from "../desktop-core/renderer/releaseNotes";
import { requiredUpdateDialog } from "../desktop-core/renderer/requiredUpdate";
import { KeyboardNavigation, patchHtml } from "../desktop-core/renderer/accessibility";
import { desktopMessages } from "../desktop-core/renderer/locale";
import { desktopFeatureMessages } from "../desktop-core/renderer/featureLocale";
import { TrafficRates, trafficStatsMarkup, updateTrafficChart, updateTrafficHistory } from "../desktop-core/renderer/traffic";
import { EXTERNAL_AUTO_ID } from "../shared/externalPool";
import { renderGuestScreen } from "./guest";
import type { AppSettings, AppSnapshot, AppTab, TunnelServer, MacApplication, PendingApproval } from "../shared/contracts";
import { activeVariant, countryName, groupByCountry, serverProtocolShortLabel, type CountryGroup, type CountryServer } from "../shared/serverGroups";
import { shouldShowLogin } from "../shared/sessionState";
import QRCode from "qrcode";
import { isFinalState, REMOTE_COMMANDS, remoteCommandLabel, remoteIdleHint, remoteStatusText } from "../shared/remote";
import type { IssuedCommand, RemoteCommand, RemoteDevice } from "../shared/remote";
import { dropDeviceText, dropStatusText, formatDropBytes, isOpenDropState } from "../shared/drop";
import type { DropControl, DropDevice, DropTransfer } from "../shared/drop";
import { dropAmountText, dropDeviceIntro, dropDeviceSubtitle, dropDeviceTitle, dropFilesText, dropPercent, mountDropUi } from "./dropUi";
import { mountPairingUi } from "./pairingUi";

const SUPPORT_CHAT_URL = "https://t.me/leviksupportbot";
const personalPanel = new PersonalIpPanel();
let desktopLocale = preferredDesktopLocale(undefined, window.levik.locale);
let copy = desktopMessages(desktopLocale, "macos");
let features = desktopFeatureMessages(desktopLocale);
document.documentElement.lang = desktopLocale;

let hotCopy = hotSwitchMessages(desktopLocale);

let state: AppSnapshot | null = null;
let guestScreenOpen = false;
type ViewTab = AppTab | "devices" | "drop" | "settings";
let activeTab: ViewTab = "home";
let pingedCatalog: AppSnapshot["status"] | null = null;
let quickPanel: QuickDialog | null = null;
let pauseMinutes: 15 | 60 = 15;
const systemTheme = window.matchMedia?.("(prefers-color-scheme: light)");
systemTheme?.addEventListener("change", () => {
  if (state?.settings.theme === "system") render();
});
let loginWaiting = false;
/** The main process reported this sign-in as pending; when it stops, the attempt is over. */
let loginSeenPending = false;
let loginMode: "browser" | "qr" = "browser";
/** «Вход по QR-коду»: this computer shows a QR, or takes the code a signed-in device shows. */
let qrPanel: "show" | "enter" | null = null;
let authorizationUri: string | null = null;
let authorizationCode: string | null = null;
let authorizationQrSvg: string | null = null;
let authorizationMatch: number | null = null;
let authorizationTelegramUri: string | null = null;
let approvalRequested = false;
/** Approvals hidden with "Later"; they stay pending on the server. */
const hiddenApprovals = new Set<string>();
let answeringApproval = false;
let showProcessDialog = false;
let processDialogLoading = false;
let processList: MacApplication[] = [];
let pendingProcesses = new Set<string>();
let processSearchQuery = "";
const serverCatalog = new ServerCatalog();
let devicesSubscriptionId: string | null = null;
const help = new DesktopHelp(window.levik, () => desktopLocale, render, SUPPORT_CHAT_URL);
window.addEventListener("focus", () => void help.returnToApp());
let homeRoadSaving = false;
/** "It's not the VPN": checked each time the support dialog opens. */
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let renderedSnapshotKey: string | null = null;
/** The device whose remote is open. */
let remoteDeviceId: string | null = null;
let remoteSending: RemoteCommand | null = null;
let remoteLoading = false;
let remoteRequestedAt = 0;
let remotePollTimer: ReturnType<typeof setInterval> | null = null;
const REMOTE_STALE_MS = 60_000;
const REMOTE_POLL_MS = 5_000;
const REMOTE_PLATFORM_LABELS: Record<RemoteDevice["platform"], string> = { android: "Android", windows: "Windows", macos: "macOS", linux: "Linux" };
/** Transfers with a button pressed and not answered yet. */
const dropBusy = new Set<string>();
let dropSendingTo: string | null = null;
let dropRequestedAt = 0;
const DROP_STALE_MS = 30_000;


const root = requiredElement("app");
const trafficRates = new TrafficRates();
const dropUi = mountDropUi({
  get locale() { return desktopLocale; },
  drop: () => (state && state.account && state.drop.available && !state.update.required && !shouldShowLogin(state) ? state.drop : null),
  icon,
  busy: (id) => dropBusy.has(id),
  sendingTo: () => dropSendingTo,
  send: (deviceId, files) => void sendDropFiles(deviceId, files),
  answer: (transfer, answer) => void dropAction(transfer.id, () => window.levik.answerDrop(transfer.id, answer, transfer.prompt?.code ?? null)),
  control: (id, action) => void dropAction(id, () => window.levik.controlDrop(id, action)),
  showFiles: (id) => void run(() => window.levik.showDropFiles(id)),
  toast: (message) => showToast(message),
  fileManagerHint: features.drop.macFileManagerHint,
});
const pairingUi = mountPairingUi({
  api: window.levik,
  icon,
  escapeHtml,
  escapeAttribute,
  render: () => render(),
  toast: (message) => showToast(message),
  pairingVisible: () => Boolean(state && !shouldShowLogin(state) && !state.guest && !guestScreenOpen && activeTab === "devices"),
  listen,
}, { get login() { return copy.login; }, get pairing() { return copy.pairing; } });

const keyboard = new KeyboardNavigation(root, (modal) => {
  switch (modal.getAttribute("aria-labelledby")) {
    case "approval-title": {
      const approval = visibleApproval();
      if (approval && !answeringApproval) {
        hiddenApprovals.add(approval.id);
        render();
      }
      break;
    }
    case "process-dialog-title": closeProcessDialog(); break;
    case "devices-dialog-title": closeDevicesDialog(); break;
    case "remote-dialog-title": closeRemoteDialog(); break;
    case "quick-dialog-title": quickPanel = null; render(); break;
    case "support-dialog-title": help.close(); break;
  }
});
let eventBindings = new AbortController();
function listen<K extends keyof HTMLElementEventMap>(element: HTMLElement | null, type: K, handler: (event: HTMLElementEventMap[K]) => void): void {
  element?.addEventListener(type, handler, { signal: eventBindings.signal });
}

function render(preserveScroll = true): void {
  keyboard.beforeRender();
  eventBindings.abort();
  eventBindings = new AbortController();
  try { renderContent(preserveScroll); }
  finally {
    keyboard.afterRender();
    syncConnectionDial(root);
    updateTrafficChart(root, trafficRates, formatBytes, desktopLocale);
    updateTrafficHistory(root, state?.trafficHistory ?? [], formatBytes, desktopLocale);
  }
}

render();
void window.levik.snapshot().then((snapshot) => {
  state = snapshot;
  trafficRates.sample(snapshot, performance.now());
  render();
});

window.levik.onNavigate((tab) => {
  activeTab = tab;
  quickPanel = null;
  devicesSubscriptionId = null;
  render(false);
});

window.levik.onSnapshot((snapshot) => {
  if (!snapshot.sessionAvailable || snapshot.guest) help.close(true);
  if (snapshot.status !== state?.status || snapshot.sessionStartedAt !== state?.sessionStartedAt) trafficRates.sample(snapshot, performance.now());
  state = snapshot;
  if (loginWaiting && snapshot.loginPending) loginSeenPending = true;
  if (snapshot.sessionAvailable || (loginWaiting && loginSeenPending && !snapshot.loginPending)) clearLoginWaiting();
  if (snapshot.sessionAvailable) qrPanel = null;
  const nextSnapshotKey = snapshotRenderKey(snapshot);
  if (renderedSnapshotKey === nextSnapshotKey) {
    updateLiveData();
  } else {
    render();
  }
});

const sessionDurationTimer = setInterval(() => {
  if (document.hidden) return;
  if (state) {
    trafficRates.sample(state, performance.now());
    updateTrafficChart(root, trafficRates, formatBytes, desktopLocale);
  }
  document.querySelectorAll<HTMLElement>("[data-session-duration]").forEach((element) => {
    element.textContent = formatDuration(sessionSeconds());
  });
}, 1_000);
window.addEventListener("pagehide", () => clearInterval(sessionDurationTimer), { once: true });

function renderContent(preserveScroll: boolean): void {
  const contentScrollTop = preserveScroll ? document.querySelector<HTMLElement>(".content")?.scrollTop ?? 0 : 0;
  const openHistory = document.querySelector<HTMLDetailsElement>("[data-traffic-history] details")?.open;
  const logScrollTop = preserveScroll ? document.querySelector<HTMLElement>(".log-view")?.scrollTop ?? 0 : 0;
  const processScrollTop = preserveScroll ? document.querySelector<HTMLElement>(".process-list")?.scrollTop ?? 0 : 0;
  if (!state) {
    renderedSnapshotKey = null;
    patchHtml(root, `<main class="login">${loadingSkeleton(copy.shell.loading, 4)}</main>`);
    return;
  }
  const nextLocale = preferredDesktopLocale(state.settings.language, window.levik.locale);
  if (nextLocale !== desktopLocale) {
    desktopLocale = nextLocale;
    copy = desktopMessages(desktopLocale, "macos");
    features = desktopFeatureMessages(desktopLocale);
    hotCopy = hotSwitchMessages(desktopLocale);
    maintenanceTime = new Intl.DateTimeFormat(desktopLocale, { hour: "2-digit", minute: "2-digit" });
    document.documentElement.lang = desktopLocale;
  }
  document.documentElement.dataset.theme = effectiveTheme(state.settings.theme, systemTheme?.matches ?? false);
  if (activeTab !== "home" || !state.sessionAvailable || state.guest || state.update.required ||
      (quickPanel === "pause" && (state.status !== "connected" || state.pauseUntil))) quickPanel = null;
  document.documentElement.dataset.advancedMode = String(state.settings.advancedMode === true);
  renderedSnapshotKey = snapshotRenderKey(state);
  dropUi.update();
  if (state.update.required) {
    patchHtml(root, requiredUpdateDialog(state.update, copy, escapeHtml));
    listen(document.getElementById("required-update-button"), "click", () => void run(() => {
      if (state?.update.status === "downloaded") return window.levik.installUpdate();
      if (state?.update.status === "available") return window.levik.downloadUpdate();
      return window.levik.checkForUpdates();
    }));
    return;
  }
  if (state.guest || guestScreenOpen) {
    renderGuestScreen(root, state, "macos", run, () => { guestScreenOpen = false; render(); }, desktopLocale);
    return;
  }
  if (shouldShowLogin(state)) {
    pairingUi.stop();
    renderLogin();
    pairingUi.bind();
    return;
  }
  const plan = state.account?.subscriptions.find((item) => item.uuid === state?.selectedSubscriptionId);
  patchHtml(root, `
    <div class="shell desktop-shell mac" data-view="${activeTab}">
      ${desktopNav(desktopLocale, activeTab, state.account?.userLabel ?? "", plan?.title ?? "",
        false, document.documentElement.dataset.theme === "light", escapeHtml)}
      <main class="content"><div class="content-inner">${activeTab === "home" ? renderUpdateNews() + renderUpdateNotice() : ""}${renderAnnouncements()}${renderTelemetryNotice()}${renderPage()}</div></main>
    </div>
    ${quickPanel ? quickDialog(quickPanel, desktopLocale, state.settings.routingMode, pauseMinutes) : ""}
    ${showProcessDialog ? renderProcessDialog() : ""}
    ${devicesSubscriptionId ? renderDevicesDialog(devicesSubscriptionId) : ""}
    ${renderSupportDialog()}
    ${remoteDeviceId ? renderRemoteDialog(remoteDeviceId) : ""}
    ${renderApprovalDialog()}`);
  bindCommonEvents();
  bindPageEvents();
  bindPanels();
  bindQuickActions();
  bindApprovalDialog();
  bindRemoteDialog();
  bindDrop();
  if (activeTab !== "servers") pingedCatalog = null;
  else if (pingedCatalog !== state.status && !state.busy && state.servers.length) {
    pingedCatalog = state.status;
    const { serverLatencies, servers } = state;
    if (servers.some(({ id }) => id !== EXTERNAL_AUTO_ID && serverLatencies[id] == null)) void run(() => window.levik.pingServers());
  }
  if (activeTab === "devices") loadRemoteIfStale();
  if (activeTab === "drop") loadDropIfStale();
  applyProgressWidths();
  applyProcessFilter();
  applyServerFilter();
  if (openHistory) {
    updateTrafficHistory(root, state.trafficHistory ?? [], formatBytes, desktopLocale);
    document.querySelector("[data-traffic-history] details")?.setAttribute("open", "");
  }
  const content = document.querySelector<HTMLElement>(".content");
  if (content) content.scrollTop = contentScrollTop;
  const logView = document.querySelector<HTMLElement>(".log-view");
  if (logView) logView.scrollTop = logScrollTop;
  const processListElement = document.querySelector<HTMLElement>(".process-list");
  if (processListElement) processListElement.scrollTop = processScrollTop;
}

/** «Показать QR-код»: a signed-in device scans it, or types the code under it. */
function renderLoginQr(): string {
  const login = copy.login;
  if (!(loginWaiting && loginMode === "qr")) {
    return `<p class="login-qr-caption">${login.expired}</p>
      <button class="button primary login-primary" id="qr-restart-button" ${state?.busy ? "disabled" : ""}>${icon("refresh")} ${login.newQr}</button>`;
  }
  return `<div class="login-qr" role="img" aria-label="${login.qrLabel}">${authorizationQrSvg ?? `<span class="spinner"></span>`}</div>
    ${authorizationCode ? `<div class="login-code" aria-label="${login.codeLabel} ${escapeAttribute(authorizationCode.split("").join(" "))}">${escapeHtml(authorizationCode)}</div>` : ""}
    <p class="login-qr-caption">${login.scanHint}</p>
    ${renderLoginMatch()}`;
}

function renderLogin(): void {
  const login = copy.login;
  const qrActive = qrPanel !== null;
  patchHtml(root, `
    <main class="login pn-login">
      <div class="pn-login-art" aria-hidden="true"><span class="levik-mark"></span><strong>Levik VPN</strong></div>
      <section class="pn-login-inner"><div class="login-card">
        <h1>${login.welcome}</h1>
        <p class="pn-login-intro">${panelText("Подключите этот компьютер к своей подписке.", "Connect this computer to your subscription.")}</p>
        ${qrActive ? `
          <div class="pairing-switch login-switch" role="group" aria-label="${login.qrSignIn}">
            <button class="${qrPanel === "show" ? "active" : ""}" data-login-qr="show" aria-pressed="${qrPanel === "show"}">${login.showQr}</button>
            <button class="${qrPanel === "enter" ? "active" : ""}" data-login-qr="enter" aria-pressed="${qrPanel === "enter"}">${login.enterCode}</button>
          </div>
          ${qrPanel === "show" ? renderLoginQr() : pairingUi.renderCodeSignIn()}
          <button class="button login-secondary" id="cancel-login-button">${icon("close")} ${login.cancel}</button>
        ` : `<button class="button primary login-primary" id="login-button" ${state?.busy || loginWaiting ? "disabled" : ""}>
          ${state?.busy ? `<span class="spinner"></span>` : icon("login")} ${loginWaiting ? login.waiting : login.signIn}
        </button>
        ${loginWaiting ? renderLoginMatch() : ""}
        ${loginWaiting && authorizationUri ? `<button class="button compact login-secondary" id="reopen-login-button">${icon("external")} ${approvalRequested ? login.confirmBrowser : login.reopenBrowser}</button>` : ""}
        ${!loginWaiting ? `<button class="button login-secondary" id="qr-login-button">${icon("qr")} ${login.qrSignIn}</button>` : ""}`}
        <button class="button login-secondary" id="guest-open" ${state?.busy || loginWaiting ? "disabled" : ""}>${glyph("wifi", 19)} ${login.guest}</button>
        <div class="login-status">${escapeHtml(state?.statusDetail ?? (loginWaiting && !authorizationMatch ? login.browserHint : ""))}</div>
      </div></section>
    </main>`);
  listen(document.getElementById("guest-open"), "click", openGuestScreen);
  listen(document.getElementById("telegram-login-button"), "click", () => {
    if (authorizationTelegramUri) void run(() => window.levik.openExternal(authorizationTelegramUri as string));
  });
  listen(document.getElementById("login-button"), "click", () => void beginLogin("browser"));
  listen(document.getElementById("qr-login-button"), "click", () => {
    qrPanel = "show";
    void beginLogin("qr");
  });
  listen(document.getElementById("qr-restart-button"), "click", () => void beginLogin("qr"));
  document.querySelectorAll<HTMLButtonElement>("[data-login-qr]").forEach((button) => listen(button, "click", () => {
    const next = button.dataset.loginQr === "enter" ? "enter" : "show";
    if (next === qrPanel) return;
    qrPanel = next;
    if (next === "show") {
      void beginLogin("qr");
      return;
    }
    // The QR of this computer stops working once the user types a code instead.
    if (loginWaiting) void run(() => window.levik.cancelLogin());
    clearLoginWaiting();
    render();
  }));
  listen(document.getElementById("cancel-login-button"), "click", () => {
    if (loginWaiting) void run(() => window.levik.cancelLogin());
    qrPanel = null;
    clearLoginWaiting();
    render();
  });
  listen(document.getElementById("reopen-login-button"), "click", () => {
    const uri = authorizationUri;
    if (uri) void run(() => window.levik.openExternal(uri));
  });
}

function openGuestScreen(): void { guestScreenOpen = true; render(); }

function renderPage(): string {
  switch (activeTab) {
    case "home": return renderHome();
    case "servers": return renderServers();
    case "stats": return renderStats();
    case "devices":
    case "drop":
    case "settings":
    case "profile": return renderProfile();
  }
}

function renderHome(): string {
  if (!state) return "";
  const access = accessView(state);
  if (access) return accessCard(access, desktopLocale, state.busy);
  const home = copy.home;
  const connected = state.status === "connected";
  const transitional = ["connecting", "disconnecting", "reconnecting"].includes(state.status);
  const cancellableProbe = state.smartAutoProbing === true;
  const disconnectAction = connected || cancellableProbe || (state.status === "error" && state.settings.killSwitch);
  const server = state.hotSwitch?.phase === "uncertain" ? null : selectedServer();
  const uncertain = state.hotSwitch?.phase === "uncertain";
  const automatic = state.settings.automaticServer;
  const groups = groupByCountry(state.servers.filter((item) => item.id !== EXTERNAL_AUTO_ID), copy.servers.numbered);
  const items = groups.flatMap((group) => group.nodes.map((node) => ({ node, group })));
  const selectedNode = items.find(({ node }) => node.variants.some((v) => v.id === server?.id));
  const choice = ({ node, group }: typeof items[number]): ServerChoice => {
    const variant = activeVariant(node, server?.id ?? null);
    const title = countryTitle(group);
    return {
      id: variant.id, title, caption: node.label !== title ? node.label : "",
      flagSvg: group.countryCode ? countryFlagSvg(group.countryCode) : glyph("globe"),
      latency: state?.serverLatencies[variant.id],
    };
  };
  const favorites = items.filter(({ node }) => isFavoriteNode(node)).slice(0, 3).map((item) => {
    const favorite = choice(item);
    const switchLabel = favorite.id !== server?.id ? serverSwitchLabel(state, favorite.id, desktopLocale) : null;
    if (switchLabel === hotCopy.reconnectRequired) favorite.reconnect = switchLabel;
    return favorite;
  });
  const selected = selectedNode && (connected || !automatic) ? choice(selectedNode) : {
    id: "", title: uncertain ? hotCopy.routeNotConfirmed : automatic ? "Smart Auto" :
      server?.id === EXTERNAL_AUTO_ID ? home.unlimitedAuto : home.noServer,
    caption: automatic && !uncertain ? home.automatic : "", flagSvg: "",
  };
  if (automatic && connected && selectedNode) selected.caption = [selected.caption, "Smart Auto"].filter(Boolean).join(" · ");
  const options = `${state.hotSwitch?.phase === "uncertain" ? `<option value="" selected disabled>${hotCopy.routeNotConfirmed}</option>` : ""}
            ${state.servers.length ? `<option value="auto" ${state.settings.automaticServer && state.hotSwitch?.phase !== "uncertain" ? "selected" : ""}>${escapeHtml(state.settings.automaticServer && automaticServerName() ? `${home.automatic} · ${automaticServerName()}` : home.auto)}</option>${state.servers.some((server) => server.id === EXTERNAL_AUTO_ID) ? `<option value="${EXTERNAL_AUTO_ID}" ${manualServerId() === EXTERNAL_AUTO_ID ? "selected" : ""}>${home.unlimitedAuto}</option>` : ""}${groups.map(serverOptions).join("")}` : `<option>${home.noServer}</option>`}`;
  return dashboard({
    status: state.status, busy: state.busy, canDisconnect: disconnectAction, disabled: (transitional || state.busy) && !cancellableProbe,
    pausedUntil: state.pauseUntil ? maintenanceTime.format(state.pauseUntil) : "",
    duration: formatDuration(sessionSeconds()), mode: state.settings.routingMode,
    selected, favorites, options, canChoose: state.servers.length > 0 && !state.busy,
    uncertain, detail: state.statusDetail ?? "",
    notice: externalPoolProgress() + renderHotSwitchNotice(state, desktopLocale, escapeHtml),
    download: formatBytes(state.downloadBytes), upload: formatBytes(state.uploadBytes),
  }, desktopLocale, escapeHtml);
}

function externalPoolProgress(): string {
  const progress = state?.externalPoolProgress;
  if (!progress) return "";
  const home = copy.home;
  return `<div class="external-check" role="status" aria-live="polite"><div class="external-check-orbit" aria-hidden="true"><span></span><span></span><span></span></div><strong>${home.routeSearch}</strong><p>${home.routeSearchHint}</p><progress max="${progress.total}" value="${progress.checked}" aria-label="${home.checkedServers}"></progress><small>${home.routeSearchCount(progress.checked, progress.total)}</small></div>`;
}

function renderServers(): string {
  const snapshot = state;
  if (!snapshot) return "";
  const regular = snapshot.servers.filter((server) => server.id !== EXTERNAL_AUTO_ID);
  const countries = groupByCountry(regular, copy.servers.numbered).map((country) => {
    const code = country.countryCode || country.nodes[0]!.countryCode;
    return {
      code: country.countryCode,
      title: countryTitle(country),
      aliases: [code, countryName(code, "ru"), countryName(code, "en")],
      flag: countryFlagSvg(code),
      nodes: country.nodes.map((node) => {
        const server = activeVariant(node, snapshot.selectedServerId);
        return {
          id: server.id,
          label: node.label,
          latency: snapshot.serverLatencies[server.id],
          favorite: isFavoriteNode(node),
          maintenance: maintenanceLabel(node),
          load: serverLoadLabel(snapshot.serverLoad[server.id]),
          protocol: serverProtocol(server),
          variants: node.variants.map((item) => ({ id: item.id, name: item.name, protocol: serverProtocolShortLabel(item) })),
        };
      }),
    };
  });
  return serverCatalog.render({
    snapshot, countries, locale: desktopLocale, manualId: manualServerId(),
    automatic: snapshot.settings.automaticServer, automaticName: automaticServerName(),
    automaticLatency: latencyLabel(snapshot.selectedServerId ? snapshot.serverLatencies[snapshot.selectedServerId] : undefined),
    advanced: snapshot.settings.advancedMode === true,
    unlimitedId: snapshot.servers.some((server) => server.id === EXTERNAL_AUTO_ID) ? EXTERNAL_AUTO_ID : null,
    searchIcon: icon("search"), escape: escapeHtml,
  });
}

let maintenanceTime = new Intl.DateTimeFormat(desktopLocale === "en" ? "en-US" : "ru-RU", { hour: "2-digit", minute: "2-digit" });

/** Node load from the website: free below 0.4, busy below 0.75, crowded above. */

function serverLoadLabel(load: number | undefined): { level: "free" | "busy" | "full"; text: string } | null {
  if (load === undefined) return null;
  if (load < 0.4) return { level: "free", text: copy.servers.load.free };
  if (load < 0.75) return { level: "busy", text: copy.servers.load.busy };
  return { level: "full", text: copy.servers.load.full };
}

/** The server picked by hand; null while Smart Auto chooses. */
function manualServerId(): string | null {
  return state && !state.settings.automaticServer && state.hotSwitch?.phase !== "uncertain" ? state.selectedServerId : null;
}

/** «Германия · Франкфурт» for the server Smart Auto is on now. */
function automaticServerName(): string | null {
  if (!state?.selectedServerId || state.hotSwitch?.phase === "uncertain") return null;
  for (const country of groupByCountry(state.servers.filter((server) => server.id !== EXTERNAL_AUTO_ID), copy.servers.numbered)) {
    const node = country.nodes.find((item) => item.variants.some((variant) => variant.id === state?.selectedServerId));
    if (node) return country.nodes.length > 1 ? `${countryTitle(country)} · ${node.label}` : countryTitle(country);
  }
  return null;
}

/** Quick-connect choices: one per server, «Германия · Франкфурт» when the country has several. */
function serverOptions(country: CountryGroup): string {
  const title = countryTitle(country);
  return country.nodes.map((node) => {
    const variant = activeVariant(node, state?.selectedServerId ?? null);
    const name = country.nodes.length > 1 ? `${title} · ${node.label}` : title;
    const hint = serverSwitchLabel(state, variant.id, desktopLocale);
    return `<option value="${escapeAttribute(variant.id)}" ${variant.id === manualServerId() ? "selected" : ""}>${escapeHtml(hint ? `${name} · ${hint}` : name)}</option>`;
  }).join("");
}

function latencyLabel(latency: number | null | undefined): string {
  return latency === undefined ? copy.servers.unmeasured : latency === null ? copy.servers.noResponse : copy.servers.latency(latency);
}

function maintenanceLabel(node: CountryServer): string {
  const end = node.variants.map((variant) => state?.serverMaintenance[variant.id]).find((value) => value !== undefined);
  return end === undefined ? "" : copy.servers.maintenance(maintenanceTime.format(end));
}

function isFavoriteNode(node: CountryServer): boolean {
  return node.variants.some((variant) => state?.settings.favoriteServerIds.includes(variant.id));
}

/** A country follows the UI locale. An ungrouped server keeps its subscription name. */
function countryTitle(country: CountryGroup): string {
  return (country.countryCode ? countryName(country.countryCode, desktopLocale) : null) ?? country.nodes[0]!.label;
}

function renderStats(): string {
  if (!state) return "";
  const stats = copy.stats;
  const live = state.status === "connected";
  const sessionTitle = live ? (desktopLocale === "en" ? "Current session" : "Текущий сеанс")
    : (desktopLocale === "en" ? "Last session" : "Последний сеанс");
  return `
    <header class="page-header"><div><h1>${stats.title}</h1><div class="subtitle">${stats.subtitle}</div></div></header>
    <section class="session-stats card">
      <h2 class="card-title">${sessionTitle}</h2>
      ${statCard("clock", live ? formatDuration(sessionSeconds()) : "—", stats.duration, live)}
      ${statCard("download", formatBytes(state.downloadBytes), stats.received, false, "data-download-bytes")}
      ${statCard("upload", formatBytes(state.uploadBytes), stats.sent, false, "data-upload-bytes")}
      <button class="button" id="home-diagnosis-button">${glyph("signal", 17)} ${desktopLocale === "en" ? "Check connection" : "Проверить сеть"}</button>
    </section>
    ${trafficStatsMarkup(desktopLocale, state.status === "connected")}
    <details class="logs card"><summary>${stats.diagnostics}</summary><div class="card-caption">${stats.privacy}</div><div class="log-view">${escapeHtml(state.logs.join("\n") || stats.empty)}</div></details>`;
}

type PanelSection = "general" | "security" | "routes" | "appearance";
let panelSection: PanelSection = "general";

function panelText(ru: string, en: string): string {
  return desktopLocale === "en" ? en : ru;
}

function panelHeader(title: string, action = "", id = ""): string {
  return `<header class="page-header pn-header"><h1${id ? ` id="${id}"` : ""}>${title}</h1>${action}</header>`;
}

function panelRow(mark: string, label: string, attributes: string, tone = "", detail = ""): string {
  return `<button type="button" class="pn-row" ${attributes}><span class="pn-icon ${tone}">${mark}</span>
    <span class="pn-copy">${label}</span>${detail ? `<span class="pn-value">${detail}</span>` : ""}${glyph("chevron", 17)}</button>`;
}

function panelOrb(mark: string): string {
  return `<div class="pn-orb" aria-hidden="true"><span>${mark}</span></div>`;
}

function renderProfile(): string {
  if (!state) return "";
  if (activeTab === "settings") return renderSettingsPanel();
  if (activeTab === "devices") return renderRemoteDevices();
  if (activeTab === "drop") return renderDrop();

  const { profile } = copy;
  const { account } = state;
  const name = account?.userLabel || "Levik Account";
  const selected = account?.subscriptions.find((item) => item.uuid === state?.selectedSubscriptionId) ?? account?.subscriptions[0];
  const count = selected && selected.devicesAvailable !== false ? String(selected.devices.used) : "";
  const cabinet = `<button class="button pn-link" id="cabinet-button">${glyph("arrowUpRight", 18)} ${profile.cabinet}</button>`;
  const homeRoad = renderHomeRoad();
  return `<section class="pn-page pn-profile">
    ${panelHeader(copy.shell.profile, cabinet)}
    <div class="pn-grid">
      <div class="pn-stack">
        ${account?.subscriptions.map(subscriptionCard).join("") || `<section class="pn-box pn-no-plan">
          ${panelOrb(glyph("layers", 34))}<h2>${account ? profile.noSubs : "Levik Account"}</h2>
          ${account ? "" : `<p>${profile.offline}</p>`}
          <button class="button primary" id="access-retry" ${state.busy ? "disabled" : ""}>${glyph("refresh")} ${panelText("Обновить данные", "Refresh account")}</button>
        </section>`}
      </div>
      <div class="pn-stack pn-options">
        <section class="pn-box pn-group">
          <div class="pn-user"><span class="pn-avatar">${escapeHtml(Array.from(name)[0]?.toUpperCase() ?? "L")}</span>
            <div class="pn-copy"><h2>${escapeHtml(name)}</h2><small>${account ? profile.accountSynced : "Levik Account"}</small></div>
            <button class="button icon-button" id="refresh-button" aria-label="${panelText("Обновить данные аккаунта", "Refresh account")}" ${state.busy ? "disabled" : ""}>${glyph("refresh", 18)}</button>
          </div>
          ${panelRow(glyph("devices"), features.remote.title, 'data-tab="devices"', "blue", count)}
          ${panelRow(icon("qr"), copy.pairing.connect, 'id="panel-connect-device" data-tab="devices"', "aqua")}
        </section>
        <section class="pn-box pn-group">
          ${state.account && state.drop.available ? panelRow(glyph("send"), "LevikDrop", 'data-tab="drop"', "blue") : ""}
          ${renderGuestEntry()}
          ${homeRoad ? `<details id="panel-home-road" ${panelHomeOpen ? "open" : ""}>
            <summary class="pn-row"><span class="pn-icon purple">${icon("home")}</span><span class="pn-copy">${copy.road.title}</span>${glyph("chevron", 17)}</summary>
            ${homeRoad}</details>` : ""}
        </section>
        <section class="pn-box pn-group">
          ${panelRow(glyph("split"), copy.rules.title, 'id="service-routes-button"', "aqua")}
          ${panelRow(glyph("settings"), copy.settings.title, 'data-tab="settings"')}
          ${panelRow(glyph("help"), profile.support, 'id="support-button"')}
        </section>
        <button class="pn-leave" id="logout-button">${panelText("Выйти на этом устройстве", "Sign out on this device")}</button>
      </div>
    </div>
  </section>`;
}

let panelHomeOpen = false;

function renderSettingsPanel(): string {
  const tabs: Array<readonly [PanelSection, string, string]> = [
    ["general", panelText("Основные", "General"), glyph("settings")],
    ["security", panelText("Защита", "Protection"), glyph("shield")],
    ["routes", panelText("Маршруты", "Routing"), glyph("split")],
    ["appearance", copy.settings.theme, glyph("palette")],
  ];
  return `<section class="pn-page">
    ${panelHeader(copy.settings.title)}
    <div class="pn-settings">
      <nav class="pn-tabs" aria-label="${copy.settings.title}">
        ${tabs.map(([key, title, mark]) => `<button id="panel-${key}" data-panel-section="${key}" aria-pressed="${panelSection === key}">${mark} ${title}</button>`).join("")}
      </nav>
      <div class="pn-stack" id="panel-settings-body">${renderPanelSection()}</div>
    </div>
  </section>`;
}

function renderPanelSection(): string {
  if (!state) return "";
  const s = copy.settings;
  const value = state.settings;
  switch (panelSection) {
    case "general":
      return `<section class="pn-box pn-settings-card"><h2>${panelText("Приложение", "App")}</h2>
        ${switchSetting(s.launchAtLogin, s.launchAtLoginHelp, "launchAtLogin", value.launchAtLogin)}
        ${switchSetting(s.autoConnect, s.autoConnectHelp, "autoConnectOnLaunch", value.autoConnectOnLaunch)}
        ${switchSetting(s.closeToTray, s.closeToTrayHelp, "closeToTray", value.closeToTray)}
        ${switchSetting(s.trayIcon, s.trayIconHelp, "showTrayIcon", value.showTrayIcon)}
        ${selectSetting(s.language, s.languageHelp, "language", value.language ?? "auto", [["auto", s.languageAuto], ["ru", "Русский"], ["en", "English"]])}
      </section>
      <section class="pn-box pn-settings-card"><h2>${panelText("Обновления", "Updates")}</h2>
        ${switchSetting(s.autoUpdate, s.autoUpdateHelp, "autoInstallUpdates", value.autoInstallUpdates ?? false)}
        ${selectSetting(s.updateChannel, s.updateChannelHelp, "update-channel", value.updateChannel ?? "stable", [["stable", s.updateStable], ["beta", s.updateBeta]], ["checking", "downloading", "downloaded", "installing"].includes(state.update.status))}
        ${updateSetting()}
      </section>`;
    case "security":
      return `<section class="pn-box pn-settings-card"><h2>${panelText("Соединение", "Connection")}</h2>
        ${switchSetting(s.reconnect, s.reconnectHelp, "autoReconnect", value.autoReconnect)}
        ${switchSetting("Kill Switch", s.killSwitchHelp, "killSwitch", value.killSwitch)}
        ${switchSetting("DNS over HTTPS", s.dohHelp, "useDoh", value.useDoh)}
        ${switchSetting(s.preventDnsLeaks, s.preventDnsLeaksHelp, "preventDnsLeaks", value.preventDnsLeaks)}
        <details class="advanced-settings" id="advanced-settings" ${advancedSettingsOpen ? "open" : ""}>
          <summary>${s.advanced}</summary>
          <label class="setting-row" for="dns-server"><span><span class="setting-name">${s.dns}</span><span class="setting-help">${value.useDoh ? s.dohServerHelp : s.dnsServerHelp}</span></span><input id="dns-server" class="dns-server-input" value="${escapeAttribute(value.dnsServer)}" list="dns-presets" inputmode="decimal" maxlength="15"></label>
          <datalist id="dns-presets"><option value="1.1.1.1">Cloudflare</option><option value="8.8.8.8">Google</option><option value="94.140.14.14">AdGuard</option><option value="9.9.9.9">Quad9</option></datalist>
          ${switchSetting("Anti-DPI", s.antiDpiHelp, "antiDpiEnabled", value.antiDpiEnabled)}
        </details>
      </section>
      <section class="pn-box pn-settings-card"><h2>${panelText("Приватность", "Privacy")}</h2>
        ${switchSetting(s.telemetry, s.telemetryHelp, "connectionTelemetry", value.connectionTelemetry)}
        ${switchSetting(s.presence, s.presenceHelp, "sharePresence", value.sharePresence)}
      </section>`;
    case "routes":
      return `<section class="pn-box pn-settings-card"><h2>${panelText("Как направлять трафик", "Traffic routing")}</h2>
        ${selectSetting(s.routing, s.routingHelp, "routing-mode", value.routingMode, [["global",s.routeAll],["bypassRu",s.routeOutside],["blockedOnly",s.routeSelected]])}
        ${selectSetting(s.splitTunnel, s.splitTunnelHelp, "split-tunnel-mode", value.splitTunnelMode, [["off",s.splitOff],["bypass",s.splitBypass],["only",s.splitOnly]])}
        ${value.splitTunnelMode !== "off" ? `<div class="setting-row"><div><div class="setting-name">${s.apps}</div><div class="setting-help">${value.splitTunnelProcesses.length ? `${s.selected} ${value.splitTunnelProcesses.length}` : s.chooseAppsHint}</div></div><button class="button compact" id="process-picker-button">${icon("process")} ${s.choose}</button></div>` : ""}
      </section>
      ${renderServiceRoutes()}
      <section class="pn-box pn-settings-card"><h2>${panelText("Дополнительно", "Advanced")}</h2>
        ${switchSetting(s.advancedMode, s.advancedModeHelp, "advancedMode", value.advancedMode === true)}
        ${switchSetting(s.sleepAtHome, s.sleepAtHomeHelp, "sleepAtHome", value.sleepAtHome)}
        ${switchSetting(s.sync, syncHelp(), "syncSettings", value.syncSettings)}
      </section>`;
    case "appearance": {
      const current = value.theme === "system" ? "system" : value.theme === "light" ? "light" : "dark";
      return `<section class="pn-box pn-settings-card"><h2>${panelText("Тема приложения", "App theme")}</h2>
        <div class="pn-themes" role="group" aria-label="${s.theme}">
          ${(["dark", "light"] as const).map((theme) => `<button class="pn-swatch" id="panel-theme-${theme}" data-panel-theme="${theme}" aria-pressed="${theme === current}">
            <span class="pn-sample ${theme}" aria-hidden="true">
              <span class="pn-mini-nav"><span class="levik-mark"></span><i></i><i></i><i></i></span>
              <span class="pn-mini-home"><span>${glyph("power", 26)}</span><i></i></span>
            </span>
            <span class="pn-caption">${theme === "light" ? s.themeLight : s.themeDark}<i>${theme === current ? glyph("check", 16) : ""}</i></span>
          </button>`).join("")}
        </div>
        <button type="button" class="setting-row pn-toggle" role="switch" aria-checked="${current === "system"}" id="panel-theme-system" data-panel-theme="system">
          <span class="pn-icon blue">${glyph("laptop")}</span>
          <span><span class="setting-name">${panelText("Как в системе", "Use system theme")}</span><span class="setting-help">${panelText("Менять тему вместе с macOS", "Follow macOS appearance")}</span></span>
          <span class="switch ${current === "system" ? "on" : ""}" aria-hidden="true"></span>
        </button>
      </section>
      <p class="pn-note">${glyph("laptop", 17)} ${panelText("Оформление меняется только на этом компьютере.", "Appearance changes only on this computer.")}</p>`;
    }
  }
}

function bindPanels(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-panel-command]").forEach((button) => listen(button, "click", () => {
    const command = REMOTE_COMMANDS.find((item) => item === button.dataset.panelCommand);
    const device = state?.remote.devices.find((item) => item.deviceId === button.dataset.panelTarget);
    if (!device || !device.remote || device.current || !state?.account || !command || remoteSending !== null) return;
    const latest = latestRemoteCommand(device.deviceId);
    if (latest && !isFinalState(latest.state)) return;
    openRemoteDialog(device.deviceId);
    void sendRemoteCommand(device.deviceId, command);
  }));
  const road = document.querySelector<HTMLDetailsElement>("#panel-home-road");
  listen(road, "toggle", () => { if (road) panelHomeOpen = road.open; });
  document.getElementById("panel-connect-device")?.addEventListener("click", () => {
    queueMicrotask(() => {
      const pairing = document.querySelector<HTMLElement>(".pairing-card");
      pairing?.scrollIntoView?.({ block: "nearest" });
      pairing?.querySelector<HTMLButtonElement>('[data-pairing-mode][aria-pressed="true"]')?.focus({ preventScroll: true });
    });
  }, { capture: true, signal: eventBindings.signal });
  document.querySelectorAll<HTMLButtonElement>("[data-panel-section]").forEach((button) => listen(button, "click", () => {
    const section = button.dataset.panelSection;
    if (section !== "general" && section !== "security" && section !== "routes" && section !== "appearance") return;
    panelSection = section;
    render(false);
  }));
  document.querySelectorAll<HTMLButtonElement>("[data-panel-theme]").forEach((button) => listen(button, "click", () => {
    const choice = button.dataset.panelTheme;
    if (!state || (choice !== "system" && choice !== "dark" && choice !== "light")) return;
    const theme = choice === "system" && state.settings.theme === "system"
      ? document.documentElement.dataset.theme === "light" ? "light" : "dark"
      : choice;
    if (theme !== state.settings.theme) void run(() => window.levik.updateSettings({ theme }));
  }));
}

const TELEMETRY_DETAILS_URL = "https://leviknet.org/legal/privacy#connection-telemetry";

function syncHelp(): string {
  const base = copy.settings.syncHelp;
  const syncedAt = state?.settings.syncSettings ? state.settingsSyncedAt : null;
  return syncedAt ? `${base}. ${copy.settings.syncedAt} ${new Date(syncedAt).toLocaleTimeString(desktopLocale, { hour: "2-digit", minute: "2-digit" })}` : base;
}

let advancedSettingsOpen = false;
let updateNewsDismissed = false;

function renderUpdateNews(): string {
  const news = state?.updateNews;
  if (!news?.notes?.trim() || updateNewsDismissed) return "";
  return `<section class="card announcement release-card" aria-labelledby="update-news-title">
    <div class="announcement-copy">
      <h2 class="card-title" id="update-news-title">${copy.update.news} ${escapeHtml(news.version)}</h2>
      ${releaseNotesMarkup("news", news.version, news.notes, copy, escapeHtml)}
    </div>
    <button class="button icon-button" id="dismiss-update-news" aria-label="${copy.update.closeNews}">${icon("close")}</button>
  </section>`;
}

function renderUpdateNotice(): string {
  const update = state?.update;
  if (!update?.version || !["available", "downloading", "downloaded", "installing"].includes(update.status)) return "";
  const busy = update.status === "downloading" || update.status === "installing";
  const label = update.status === "downloaded" ? copy.update.install
    : update.status === "downloading" ? `${copy.update.downloading} ${update.progress ?? 0}%`
    : update.status === "installing" ? copy.update.installing : copy.update.download;
  return `<section class="card announcement release-card" aria-labelledby="update-notice-title">
    <div class="announcement-copy">
      <h2 class="card-title" id="update-notice-title">${escapeHtml(update.releaseTitle ?? `${copy.update.available} ${update.version}`)}</h2>
      ${releaseNotesMarkup("notice", update.version, update.releaseNotes, copy, escapeHtml)}
    </div>
    <button class="button primary compact" id="update-button" ${busy ? "disabled" : ""}>${label}</button>
  </section>`;
}

function renderAnnouncements(): string {
  if (!state?.announcements.length) return "";
  return state.announcements.map((item) => `<section class="announcement card ${item.level}" role="${item.level === "critical" ? "alert" : "status"}" aria-labelledby="announcement-${escapeAttribute(item.id)}">
    <div class="announcement-copy"><h2 class="card-title" id="announcement-${escapeAttribute(item.id)}">${escapeHtml(item.title)}</h2><p class="card-caption">${escapeHtml(item.body)}</p></div>
    <div class="announcement-actions">${item.linkUrl ? `<button class="button compact" data-announcement-link="${escapeAttribute(item.linkUrl)}">${icon("external")} ${copy.notice.details}</button>` : ""}<button class="button icon-button" data-dismiss-announcement="${escapeAttribute(item.id)}" aria-label="${copy.notice.dismiss}">${icon("close")}</button></div>
  </section>`).join("");
}

function renderTelemetryNotice(): string {
  if (!state || state.settings.telemetryNoticeShown) return "";
  return `<section class="telemetry-notice card" aria-labelledby="telemetry-notice-title">
    <div><h2 class="card-title" id="telemetry-notice-title">${copy.notice.telemetryTitle}</h2>
    <p class="card-caption">${copy.notice.telemetryDescription}</p></div>
    <div class="telemetry-notice-actions"><button class="button compact" id="telemetry-details-button">${icon("external")} ${copy.notice.details}</button><button class="button compact" id="telemetry-decline-button">${copy.notice.telemetryDecline}</button><button class="button compact primary" id="telemetry-accept-button">${copy.notice.telemetryAccept}</button></div>
  </section>`;
}

function subscriptionCard(subscription: NonNullable<AppSnapshot["account"]>["subscriptions"][number]): string {
  const { profile } = copy;
  const selected = state?.selectedSubscriptionId === subscription.uuid;
  const id = escapeAttribute(subscription.uuid);
  const { traffic, devices } = subscription;
  const expires = subscription.expireAt ? new Date(subscription.expireAt) : null;
  const status = escapeHtml(subscriptionLabel(subscription, desktopLocale));
  const until = expires && Number.isFinite(expires.getTime())
    ? panelText("До ", "Until ") + expires.toLocaleDateString(desktopLocale, { day: "numeric", month: "long", year: "numeric" })
    : "";
  const usage = subscription.lteStatus === "unknown"
    ? panelText("Лимит не подтверждён", "Allowance unknown")
    : `${formatBytes(traffic.usedBytes)} ${profile.of} ${traffic.limitBytes > 0 ? formatBytes(traffic.limitBytes) : "∞"}`;
  const meter = (label: string, value: string, used: number, limit: number): string => {
    const percent = limit > 0 ? Math.max(0, Math.min(100, Math.round(100 * used / limit))) : 0;
    return `<div class="pn-quota"><span>${label}</span><b>${value}</b></div>
      ${limit > 0 ? `<div class="progress" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span class="progress-fill" data-progress="${percent}"></span></div>` : ""}`;
  };
  return `<article class="subscription-wrap pn-subscription">
    <button class="pn-pass" data-subscription-id="${id}" aria-pressed="${selected}">
      <span>${glyph("layers", 21)} <b>${escapeHtml(subscription.title)}</b>${glyph(selected ? "check" : "arrowUpRight", 20)}</span>
      <strong>${until || status}</strong>
      <span>${glyph("shield", 18)} ${until ? status : panelText("Срок не указан", "No expiry date listed")}</span>
    </button>
    ${personalPanel.render(subscription, desktopLocale)}
    <div class="pn-box pn-allowance">
      <h2>${panelText("Подписка", "Subscription")}</h2>
      ${meter(profile.usedTraffic, usage, traffic.usedBytes, subscription.lteStatus === "unknown" ? 0 : traffic.limitBytes)}
      ${subscription.devicesAvailable !== false
        ? meter(profile.devices, `${devices.used} ${profile.of} ${devices.limit}`, devices.used, devices.limit)
        : meter(profile.devices, panelText("Нет данных", "Unavailable"), 0, 0)}
      <div class="pn-actions">
        <button class="button compact" data-devices-subscription-id="${id}">${glyph("devices", 18)} ${profile.devices}</button>
        ${subscription.shield.supported ? `<button class="button compact" data-shield-subscription-id="${id}" data-shield-enabled="${subscription.shield.enabled}" aria-pressed="${subscription.shield.enabled}">${glyph("shield", 18)} Shield · ${subscription.shield.enabled ? profile.shieldOn : profile.shieldOff}</button>` : ""}
      </div>
      ${subscription.actions.renew ? `<button class="button primary" data-renew-subscription-id="${id}">${panelText("Управление подпиской", "Manage subscription")}</button>` : ""}
    </div>
  </article>`;
}

// Guest mode lives in Profile; the login screen keeps its own entry for people without a subscription.
function renderGuestEntry(): string {
  if (!state) return "";
  return panelRow(glyph("wifi"), copy.profile.guest, `id="guest-open" title="${escapeAttribute(copy.profile.guestHint)}" ${state.busy ? "disabled" : ""}`, "aqua");
}

function renderRemoteDevices(): string {
  if (!state) return "";
  const { account, remote } = state;
  const current = remote.devices.find((device) => device.current);
  const others = remote.devices.filter((device) => !device.current);
  const target = others.find((device) => device.remote);
  const refresh = account ? `<button class="button icon-button" id="remote-refresh-button" aria-label="${features.remote.refresh}" ${remoteLoading ? "disabled" : ""}>${glyph("refresh")}</button>` : "";
  const list = !account
    ? `<p>${copy.profile.offline}</p>`
    : remote.loadedAt === null
      ? `<div class="empty">${remoteLoading ? loadingSkeleton(features.device.loading) : features.remote.error}</div>`
      : others.length ? `<div class="remote-devices">${others.map(remoteDeviceRow).join("")}</div>` : `<p>${features.device.empty}</p>`;
  return `<section class="pn-page pn-devices" aria-labelledby="remote-devices-title">
    ${panelHeader(features.remote.title, refresh, "remote-devices-title")}
    <div class="pn-grid">
      <div class="pn-stack">
        ${account && current ? `<section class="pn-box"><h2>${panelText("Этот компьютер", "This computer")}</h2>${remoteDeviceRow(current)}</section>` : ""}
        <section class="pn-box"><h2>${panelText("Другие устройства", "Other devices")}</h2>${list}</section>
        <p class="pn-note">${glyph("shield", 18)} ${features.remote.description}</p>
        ${account?.subscriptions.length ? `<section class="pn-box pn-group">${account.subscriptions.map((sub) =>
          panelRow(glyph("layers"), escapeHtml(sub.title), `data-devices-subscription-id="${escapeAttribute(sub.uuid)}"`, "purple",
            sub.devicesAvailable === false ? copy.profile.devices : `${sub.devices.used} / ${sub.devices.limit}`)).join("")}</section>` : ""}
      </div>
      <div class="pn-stack">
        ${account && target ? panelRemotePreview(target) : ""}
        ${pairingUi.renderConnectDevice()}
      </div>
    </div>
  </section>`;
}

function panelRemotePreview(device: RemoteDevice): string {
  const latest = latestRemoteCommand(device.deviceId);
  const pending = remoteSending !== null || (latest && !isFinalState(latest.state));
  const actions = REMOTE_COMMANDS.map((command) => panelRow(
    icon(REMOTE_COMMAND_ICONS[command]), escapeHtml(remoteCommandLabel(command, desktopLocale)),
    `data-panel-command="${command}" data-panel-target="${escapeAttribute(device.deviceId)}" ${pending ? "disabled" : ""}`,
    command === "connect" ? "blue" : command === "collect_diagnostics" ? "aqua" : "",
  )).join("");
  return `<section class="pn-box pn-feature pn-preview" id="panel-remote-${escapeAttribute(device.deviceId)}">
    ${panelOrb(glyph(device.platform === "android" ? "phone" : "laptop", 34))}
    <h2>${escapeHtml(device.name)}</h2>
    <p>${REMOTE_PLATFORM_LABELS[device.platform]} · ${device.online ? features.remote.online : features.remote.offline}</p>
    <div class="pn-group">${actions}</div>
    ${latest ? `<p>${escapeHtml(remoteStatusText(latest, device, desktopLocale))}</p>` : ""}
  </section>`;
}

// LevikDrop, docs/levik-drop.md: the profile section; the corner card and the drop zone are in dropUi.ts.

function renderDrop(): string {
  const drop = state?.drop;
  const refresh = `<button class="button icon-button" id="drop-refresh-button" aria-label="${features.drop.refresh}">${glyph("refresh")}</button>`;
  if (!state?.account || !drop?.available) {
    return `<section class="pn-page">${panelHeader("LevikDrop", state?.account ? refresh : "")}
      <section class="pn-box pn-feature">${panelOrb(glyph("send", 34))}
      <p>${drop?.error ? escapeHtml(drop.error) : state?.account ? panelText("Передача файлов пока недоступна.", "File transfer is currently unavailable.") : copy.profile.offline}</p>
      </section></section>`;
  }
  const devices = drop.devices.length ? drop.devices.map(dropDeviceRow).join("")
    : `<div class="empty">${drop.loadedAt === null && !drop.error ? loadingSkeleton(features.device.loading) : features.device.empty}</div>`;
  const quota = drop.quota
    ? features.drop.quota(formatDropBytes(drop.quota.usedBytes, desktopLocale), formatDropBytes(drop.quota.limitBytes, desktopLocale))
    : "";
  const transfers = drop.transfers.slice(0, 12);
  return `<section class="pn-page pn-drop" aria-labelledby="drop-title">
    ${panelHeader("LevikDrop", refresh, "drop-title")}
    <div class="pn-grid">
      <div class="pn-stack">
        <section class="pn-box pn-feature">
          ${panelOrb(glyph("send", 33))}
          <h2>${features.drop.send}</h2>${dropDeviceIntro(drop, desktopLocale)}
          <div class="pn-group drop-devices">${devices}</div>
          ${drop.error ? `<p class="drop-error" role="status">${escapeHtml(drop.error)}</p>` : ""}
        </section>
        <p class="pn-note">${glyph("shield", 18)} ${escapeHtml(features.drop.intro(drop.limits.maxFiles, formatDropBytes(drop.limits.maxBytes, desktopLocale)))}</p>
      </div>
      <div class="pn-stack">
        <section class="pn-box"><h2>${features.drop.history}</h2>
          ${transfers.length ? `<div class="drop-transfers">${transfers.map(dropTransferRow).join("")}</div>`
            : `<p>${panelText("Здесь появятся отправленные и полученные файлы.", "Sent and received files will appear here.")}</p>`}
        </section>
        <div class="pn-box pn-group">
          <button class="pn-row" id="drop-folder-button"><span class="pn-icon blue">${icon("browse")}</span>
            <span class="pn-copy">${features.drop.folder}<small class="drop-folder">${escapeHtml(drop.folder)}</small></span>
            <span class="pn-value">${features.drop.change}</span>${glyph("chevron", 17)}</button>
        </div>
        ${quota ? `<p class="pn-note">${glyph("globe", 18)} ${escapeHtml(quota)}</p>` : ""}
      </div>
    </div>
  </section>`;
}

function dropDeviceRow(device: DropDevice): string {
  const busy = false; // Relay concurrency is checked after route discovery.
  const disabled = !device.ready || busy || dropSendingTo !== null;
  const online = device.ready && device.supported;
  return `<button class="pn-row drop-device" data-drop-send="${escapeAttribute(device.deviceId)}"
    aria-label="${features.drop.sendTo} ${escapeAttribute(dropDeviceText(device))}" ${disabled ? "disabled" : ""}>
    <span class="pn-icon blue">${glyph(device.platform === "android" ? "phone" : "laptop")}</span>
    <span class="pn-copy">${dropDeviceTitle(device)}
      <small>${escapeHtml(dropDeviceSubtitle(device, busy, desktopLocale))}</small>
    </span>
    ${online ? '<span class="pn-online" aria-hidden="true"></span>' : ""}
    ${dropSendingTo === device.deviceId ? '<span class="spinner"></span>' : glyph("chevron", 17)}
  </button>`;
}

function dropTransferRow(transfer: DropTransfer): string {
  const open = isOpenDropState(transfer.state);
  const busy = dropBusy.has(transfer.id);
  const title = transfer.role === "sender" ? features.drop.to(transfer.peerName) : features.drop.from(transfer.peerName);
  const verification = open && transfer.verificationCode && !transfer.prompt
    ? `<div class="drop-code" aria-label="${features.drop.verificationCode} ${escapeAttribute(transfer.verificationCode)}">${escapeHtml(transfer.verificationCode)}</div><p class="card-caption">${features.drop.verificationHint}</p>` : "";
  const buttons: string[] = [];
  if (transfer.prompt) buttons.push(`<button class="button compact primary" data-drop-prompt="${escapeAttribute(transfer.id)}">${transfer.prompt.kind === "offer" ? features.drop.acceptOrDecline : features.drop.verify}</button>`);
  if (transfer.state === "active") buttons.push(dropControlButton(transfer, "pause", features.drop.pause, busy));
  if (transfer.state === "paused") {
    buttons.push(dropControlButton(transfer, "resume", transfer.route === "lan" ? features.drop.retryLAN : transfer.reason === "lan" ? features.drop.retryCheck : features.drop.resume, busy));
    if (transfer.route && transfer.route !== "relay" && transfer.totalBytes <= 2 * 1024 ** 3 && transfer.fileCount <= 20) buttons.push(dropControlButton(transfer, "relay", features.drop.relay, busy));
  }
  if (open) buttons.push(dropControlButton(transfer, "cancel", features.drop.cancel, busy));
  if (transfer.saved) buttons.push(`<button class="button compact" data-drop-show="${escapeAttribute(transfer.id)}">${icon("browse")} ${features.drop.showFiles}</button>`);
  const progress = open || transfer.state === "done"
    ? `<span class="progress" role="progressbar" aria-label="${features.drop.progress}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${dropPercent(transfer)}"><span class="progress-fill" data-drop-progress="${escapeAttribute(transfer.id)}" data-progress="${dropPercent(transfer)}"></span></span><span class="process-path" data-drop-amount="${escapeAttribute(transfer.id)}">${escapeHtml(dropAmountText(transfer, desktopLocale))}</span>`
    : "";
  const tone = transfer.state === "done" ? "is-done" : transfer.state === "failed" || transfer.state === "expired" ? "is-failed" : open ? `is-${transfer.state}` : "is-ended";
  return `<div class="drop-transfer card-flat ${tone}"><div class="drop-transfer-head"><span class="process-icon">${icon(transfer.state === "done" ? "check" : transfer.role === "sender" ? "upload" : "download")}</span><span class="process-copy"><span class="process-name">${escapeHtml(title)}</span><span class="process-path">${escapeHtml(dropFilesText(transfer, desktopLocale))}</span></span></div>
    ${progress}
    <p class="remote-status" aria-live="polite">${escapeHtml(dropStatusText(transfer, desktopLocale))}</p>
    ${verification}
    ${buttons.length ? `<div class="subscription-actions">${buttons.join("")}</div>` : ""}</div>`;
}

function dropControlButton(transfer: DropTransfer, action: DropControl, label: string, busy: boolean): string {
  return `<button class="button compact ${action === "cancel" ? "danger" : ""}" data-drop-control="${action}" data-drop-id="${escapeAttribute(transfer.id)}" ${busy ? "disabled" : ""}>${label}</button>`;
}

function loadDropIfStale(): void {
  const now = Date.now();
  const loadedAt = state?.drop.loadedAt ?? null;
  if (!state?.account || (loadedAt !== null && now - loadedAt < DROP_STALE_MS) || now - dropRequestedAt < DROP_STALE_MS) return;
  dropRequestedAt = now;
  void window.levik.refreshDrop().catch(() => undefined);
}

async function sendDropFiles(deviceId: string, files: File[] | null): Promise<void> {
  if (dropSendingTo) return;
  dropSendingTo = deviceId;
  render();
  try {
    await window.levik.sendDropFiles(deviceId, files);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  } finally {
    dropSendingTo = null;
    render();
  }
}

async function dropAction(id: string, action: () => Promise<void>): Promise<void> {
  dropBusy.add(id);
  render();
  try {
    await action();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  } finally {
    dropBusy.delete(id);
    render();
  }
}

function bindDrop(): void {
  listen(document.getElementById("drop-refresh-button"), "click", () => {
    dropRequestedAt = Date.now();
    void run(() => window.levik.refreshDrop());
  });
  listen(document.getElementById("drop-folder-button"), "click", () => void run(() => window.levik.chooseDropFolder()));
  document.querySelectorAll<HTMLButtonElement>("[data-drop-send]").forEach((button) => listen(button, "click", () => {
    const deviceId = button.dataset.dropSend;
    if (deviceId) void sendDropFiles(deviceId, null);
  }));
  document.querySelectorAll<HTMLButtonElement>("[data-drop-control]").forEach((button) => listen(button, "click", () => {
    const id = button.dataset.dropId;
    const action = (["pause", "resume", "cancel"] as const).find((item) => item === button.dataset.dropControl);
    if (id && action) void dropAction(id, () => window.levik.controlDrop(id, action));
  }));
  document.querySelectorAll<HTMLButtonElement>("[data-drop-show]").forEach((button) => listen(button, "click", () => {
    const id = button.dataset.dropShow;
    if (id) void run(() => window.levik.showDropFiles(id));
  }));
  document.querySelectorAll<HTMLButtonElement>("[data-drop-prompt]").forEach((button) => listen(button, "click", () => {
    const id = button.dataset.dropPrompt;
    if (id) dropUi.reveal(id);
  }));
}

// Files dropped outside a device never open in the window.
document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => event.preventDefault());

function renderServiceRoutes(): string {
  if (!state) return "";
  const labels = { applied: copy.rules.applied, pending: copy.rules.pending, unavailable: copy.rules.missing,
    unsupported: copy.rules.unsupported, suspended: copy.rules.suspended,
    error: copy.rules.error };
  const status = state.serviceRoutes;
  const description = status?.detail === "app_filter_unsupported"
    ? copy.rules.appFilterUnsupported
    : state.serviceRouteNotice ?? (status ? labels[status.state] : copy.rules.intro);
  const details = state.serviceRouteDetails ?? [];
  return `<section class="section card" aria-labelledby="service-routes-title"><h2 class="card-title" id="service-routes-title">${copy.rules.title}</h2>
    <p class="card-caption" role="status">${escapeHtml(description)}</p>
    ${details.slice(0, 8).map((route) => `<div class="setting-row"><div><div class="setting-name">${escapeHtml(route.label)}</div><div class="setting-help">${escapeHtml(route.state === "blocked" || route.state === "unavailable" ? copy.rules.unavailable : `${route.state === "fallback" ? copy.rules.fallback : ""}${route.exitName}`)}</div></div></div>`).join("")}
    ${details.length > 8 ? `<p class="card-caption">${copy.rules.more} ${details.length - 8}</p>` : ""}
    <button class="button compact" id="service-routes-button">${copy.rules.configure}</button></section>`;
}

/** «Дорога домой», docs/app-platform.md "Home road": this computer as the home exit. */
function renderHomeRoad(): string {
  const road = state?.homeRoad;
  if (!state || !road || (!road.available && !road.enabled)) return "";
  const help = road.enabled ? homeRoadStatus(road) : copy.road.disabledHelp;
  const tunnelUp = state.status === "connected" || state.status === "connecting" || state.status === "reconnecting";
  const warning = road.enabled && road.mode === "direct" && state.settings.killSwitch && tunnelUp
    ? `<span class="setting-warning">${copy.road.killSwitchWarning}</span>`
    : "";
  return `<section class="section card" aria-labelledby="home-road-title"><div class="section-head"><div><h2 class="card-title" id="home-road-title">${copy.road.title}</h2><div class="card-caption">${copy.road.intro}</div></div></div>
    <div class="settings-list"><div class="setting-row"><div><div class="setting-name">${copy.road.share}</div><div class="setting-help">${escapeHtml(help)}${warning}</div></div><button class="switch ${road.enabled ? "on" : ""}" role="switch" aria-checked="${road.enabled}" id="home-road-switch" aria-label="${copy.road.share}" ${homeRoadSaving ? "disabled" : ""}></button></div>
    ${road.enabled ? `<div class="setting-row"><div><div class="setting-name">${copy.road.access}</div><div class="setting-help">${copy.road.accessHelp}</div></div><button class="button compact" id="home-road-cabinet-button">${icon("external")} ${copy.road.configure}</button></div>` : ""}</div></section>`;
}

function homeRoadStatus(road: NonNullable<AppSnapshot["homeRoad"]>): string {
  const way = [road.mode === "vpn" ? copy.road.vpn : copy.road.direct, road.lanAccess ? copy.road.lan : ""].filter(Boolean).join(", ");
  switch (road.status) {
    case "online": return copy.road.online(road.name ?? copy.road.defaultName, way);
    case "starting": return copy.road.starting;
    case "offline": return copy.road.offline;
    case "error": return road.detail ?? copy.road.error;
    case "off": return copy.road.off;
  }
}

function remoteDeviceRow(device: RemoteDevice): string {
  const known = device.remote && !device.current;
  const mark = glyph(device.platform === "android" ? "phone" : "laptop");
  const presence = device.online
    ? [features.remote.online, device.vpnConnected ? features.remote.vpnOn : features.remote.vpnOff, device.vpnConnected && device.country ? escapeHtml(device.country) : ""].filter(Boolean).join(" · ")
    : features.remote.offline;
  const meta = [REMOTE_PLATFORM_LABELS[device.platform], device.appVersion ? `${features.remote.version} ${escapeHtml(device.appVersion)}` : ""].filter(Boolean).join(" · ");
  const summary = `<span class="pn-icon blue">${mark}</span>
    <span class="pn-copy">${escapeHtml(device.name)}<small>${meta} · ${presence}</small>
      ${!device.remote && !device.current ? `<small>${features.remote.controlUnavailable}</small>` : ""}</span>
    ${device.online ? '<span aria-hidden="true" class="pn-online"></span>' : ""}`;
  return known
    ? `<button class="pn-row" data-remote-device-id="${escapeAttribute(device.deviceId)}" aria-label="${features.remote.control}: ${escapeAttribute(device.name)} · ${meta} · ${presence}">${summary}${glyph("chevron", 17)}</button>`
    : `<div class="pn-row">${summary}</div>`;
}

function latestRemoteCommand(deviceId: string): IssuedCommand | undefined {
  // The server lists the newest command first.
  return state?.remote.commands.find((command) => command.deviceId === deviceId);
}

function renderRemoteDialog(deviceId: string): string {
  const device = state?.remote.devices.find((item) => item.deviceId === deviceId);
  if (!device) return "";
  const command = latestRemoteCommand(deviceId);
  const waiting = command !== undefined && !isFinalState(command.state);
  const note = command && state?.remote.notes[command.id];
  const buttons = REMOTE_COMMANDS.map((id) => `<button class="button remote-command" data-remote-command="${id}" ${remoteSending !== null || waiting ? "disabled" : ""}>${icon(REMOTE_COMMAND_ICONS[id])} ${remoteSending === id ? features.remote.sending : remoteCommandLabel(id, desktopLocale)}</button>`).join("");
  const status = command ? `${escapeHtml(remoteCommandLabel(command.command, desktopLocale))}: ${escapeHtml(remoteStatusText(command, device, desktopLocale))}` : escapeHtml(remoteIdleHint(device, desktopLocale));
  return `<div class="dialog-backdrop" id="remote-dialog-backdrop"><section class="process-dialog remote-dialog card" role="dialog" aria-modal="true" aria-labelledby="remote-dialog-title" aria-describedby="remote-dialog-status">
    <header class="dialog-header"><div><h2 id="remote-dialog-title">${features.remote.control}: ${escapeHtml(device.name)}</h2><p>${REMOTE_PLATFORM_LABELS[device.platform]} · ${device.online ? (device.vpnConnected ? features.remote.vpnOn : features.remote.onlineVpnOff) : features.remote.offlineLower}</p></div><button class="button icon-button" id="close-remote-dialog" aria-label="${copy.settings.close}">${icon("close")}</button></header>
    <div class="remote-commands">${buttons}</div>
    <p class="remote-status" id="remote-dialog-status" aria-live="polite">${waiting ? `<span class="spinner"></span> ` : ""}${status}</p>
    <footer class="dialog-actions"><span class="dialog-spacer"></span>${note ? `<button class="button primary" data-remote-note="${escapeAttribute(command.id)}">${icon("external")} ${features.remote.diagnostics}</button>` : ""}<button class="button" id="close-remote-dialog-footer">${copy.settings.close}</button></footer>
  </section></div>`;
}

const REMOTE_COMMAND_ICONS: Record<RemoteCommand, IconName> = {
  connect: "power",
  auto_server: "servers",
  refresh_profile: "refresh",
  check_update: "update",
  collect_diagnostics: "support",
};

function loadRemoteIfStale(): void {
  const loadedAt = state?.remote.loadedAt ?? null;
  const now = Date.now();
  if (!state?.account || remoteLoading || (loadedAt !== null && now - loadedAt < REMOTE_STALE_MS) || now - remoteRequestedAt < REMOTE_STALE_MS) return;
  void loadRemote();
}

async function loadRemote(): Promise<void> {
  remoteRequestedAt = Date.now();
  remoteLoading = true;
  render();
  try {
    await window.levik.refreshRemote();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  } finally {
    remoteLoading = false;
    render();
  }
}

async function sendRemoteCommand(deviceId: string, command: RemoteCommand): Promise<void> {
  remoteSending = command;
  render();
  try {
    await window.levik.sendRemoteCommand(deviceId, command);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  } finally {
    remoteSending = null;
    render();
  }
}

function openRemoteDialog(deviceId: string): void {
  remoteDeviceId = deviceId;
  // Live events keep the answer coming; polling covers a dropped stream.
  if (!remotePollTimer) {
    remotePollTimer = setInterval(() => {
      const command = remoteDeviceId ? latestRemoteCommand(remoteDeviceId) : undefined;
      if (command && !isFinalState(command.state) && !document.hidden) void window.levik.refreshRemote().catch(() => undefined);
    }, REMOTE_POLL_MS);
  }
  render();
}

function closeRemoteDialog(): void {
  const deviceId = remoteDeviceId;
  remoteDeviceId = null;
  if (remotePollTimer) clearInterval(remotePollTimer);
  remotePollTimer = null;
  render();
  if (deviceId) document.querySelector<HTMLButtonElement>(`[data-remote-device-id="${CSS.escape(deviceId)}"]`)?.focus({ preventScroll: true });
}

function bindRemoteDialog(): void {
  listen(document.getElementById("remote-refresh-button"), "click", () => void loadRemote());
  document.querySelectorAll<HTMLElement>("[data-remote-device-id]").forEach((button) => listen(button, "click", () => {
    const deviceId = button.dataset.remoteDeviceId;
    if (deviceId) openRemoteDialog(deviceId);
  }));
  const dialog = document.querySelector<HTMLElement>(".remote-dialog");
  const deviceId = remoteDeviceId;
  if (!dialog || !deviceId) return;
  dialog.querySelectorAll<HTMLElement>("[data-remote-command]").forEach((button) => listen(button, "click", () => {
    const command = REMOTE_COMMANDS.find((item) => item === button.dataset.remoteCommand);
    if (command) void sendRemoteCommand(deviceId, command);
  }));
  dialog.querySelectorAll<HTMLElement>("[data-remote-note]").forEach((button) => listen(button, "click", () => {
    const commandId = button.dataset.remoteNote;
    if (commandId) void run(async () => {
      await window.levik.openRemoteNote(commandId);
      showToast(features.remote.linkCopied);
    });
  }));
  listen(document.getElementById("close-remote-dialog"), "click", closeRemoteDialog);
  listen(document.getElementById("close-remote-dialog-footer"), "click", closeRemoteDialog);
  listen(document.getElementById("remote-dialog-backdrop"), "click", (event) => {
    if (event.target === event.currentTarget) closeRemoteDialog();
  });
}

function updateSetting(): string {
  if (!state) return "";
  const update = state.update;
  const settings = copy.settings;
  const canInstall = update.status === "downloaded";
  const canDownload = update.status === "available";
  const disabled = ["checking", "downloading", "installing"].includes(update.status);
  const label = canInstall ? settings.install : canDownload ? settings.download : update.status === "downloading" ? `${update.progress ?? 0}%` : update.status === "installing" ? settings.installing : settings.check;
  const notes = canDownload || canInstall || update.status === "downloading" || update.status === "installing"
    ? releaseNotesMarkup("settings", update.version, update.releaseNotes, copy, escapeHtml) : "";
  return `<div class="setting-row"><div><div class="setting-name">${settings.updates}</div><div class="setting-help">${escapeHtml(update.message ?? `${settings.currentVersion} ${state.appVersion}`)}</div>${notes}</div><button class="button compact" id="update-button" ${disabled ? "disabled" : ""}>${icon(canInstall ? "install" : "update")} ${label}</button></div>`;
}

function renderProcessDialog(): string {
  const selected = pendingProcesses;
  const settings = copy.settings;
  return `<div class="dialog-backdrop" id="process-dialog-backdrop">
    <section class="process-dialog card" role="dialog" aria-modal="true" aria-labelledby="process-dialog-title">
      <header class="dialog-header"><div><h2 id="process-dialog-title">${settings.processTitle}</h2><p>${settings.processHelp}</p></div><button class="button icon-button" id="close-process-dialog" aria-label="${settings.close}">${icon("close")}</button></header>
      <label class="process-search"><span>${icon("search")}</span><input id="process-search-input" type="search" aria-label="${settings.processSearchHint}" placeholder="${settings.processSearchHint}" autocomplete="off" value="${escapeAttribute(processSearchQuery)}" ${processDialogLoading ? "disabled" : ""} /></label>
      ${processDialogLoading ? loadingSkeleton(settings.processLoading) : processList.length ? `<div class="process-list">${processList.map((item) => `<button class="process-row ${selected.has(item.path ?? item.name) ? "selected" : ""}" data-process-name="${escapeAttribute(item.path ?? item.name)}" data-process-filter="${escapeAttribute(`${item.name} ${item.path ?? ""}`.toLocaleLowerCase("ru"))}" aria-pressed="${selected.has(item.path ?? item.name)}"><span class="process-icon">${icon("process")}</span><span class="process-copy"><span class="process-name">${escapeHtml(item.name)}</span><span class="process-path">${escapeHtml(item.path ?? settings.processStatus.idle)}</span></span><span class="process-check">${selected.has(item.path ?? item.name) ? icon("check") : ""}</span></button>`).join("")}</div>` : `<div class="empty">${settings.emptyProcesses}</div>`}
      <footer class="dialog-actions"><button class="button" id="browse-executable-button">${icon("browse")} ${settings.browse}</button><span class="dialog-spacer"></span><button class="button" id="cancel-process-dialog">${copy.login.cancel}</button><button class="button primary" id="save-process-dialog" ${processDialogLoading ? "disabled" : ""}>${icon("save")} ${settings.save}</button></footer>
    </section>
  </div>`;
}

function renderDevicesDialog(subscriptionId: string): string {
  const subscription = state?.account?.subscriptions.find((item) => item.uuid === subscriptionId);
  if (!subscription) {
    devicesSubscriptionId = null;
    return "";
  }
  const profile = copy.profile;
  return `<div class="dialog-backdrop" id="devices-dialog-backdrop"><section class="process-dialog card" role="dialog" aria-modal="true" aria-labelledby="devices-dialog-title"><header class="dialog-header"><div><h2 id="devices-dialog-title">${profile.devicesTitle}</h2>${subscription.devicesAvailable === false ? "" : `<p>${profile.slotsUsed} ${subscription.devices.used} ${profile.of} ${subscription.devices.limit}</p>`}</div><button class="button icon-button" id="close-devices-dialog" aria-label="${copy.settings.close}">${icon("close")}</button></header><div class="device-list">${subscription.devicesAvailable === false ? `<div class="empty">${desktopLocale === "en" ? "Could not load devices. Refresh your account." : "Не удалось загрузить список устройств. Обновите данные аккаунта."}</div>` : subscription.devices.items.length ? subscription.devices.items.map((device) => `<div class="device-row"><span class="process-icon">${glyph("devices", 19)}</span><span class="process-copy"><span class="process-name">${escapeHtml(device.label)}</span><span class="process-path">${escapeHtml(subscription.title)}</span></span>${subscription.actions.revokeDevice ? `<button class="button compact danger" data-revoke-device-id="${escapeAttribute(device.id)}" data-revoke-subscription-id="${escapeAttribute(subscription.uuid)}">${icon("unlink")} ${profile.unlink}</button>` : ""}</div>`).join("") : `<div class="empty">${profile.noDevices}</div>`}</div><footer class="dialog-actions"><button class="button" id="close-devices-dialog-footer">${copy.settings.close}</button></footer></section></div>`;
}

/** The number of a sign-in in progress and the ways to approve it. */
function renderLoginMatch(): string {
  if (!authorizationMatch) return "";
  const login = copy.login;
  const hint = approvalRequested
    ? login.matchAppHint
    : login.matchHint;
  return `<div class="login-match" aria-live="polite">
    <span class="login-match-label">${login.matchLabel}</span>
    <div class="login-match-number" aria-label="${login.numberLabel} ${authorizationMatch}">${authorizationMatch}</div>
    <p class="login-match-hint">${hint}</p>
    ${authorizationTelegramUri ? `<button class="button compact login-secondary" id="telegram-login-button">${icon("external")} ${login.confirmTelegram}</button>` : ""}
  </div>`;
}

function visibleApproval(): PendingApproval | null {
  const now = Date.now();
  return state?.pendingApprovals.find((approval) => !hiddenApprovals.has(approval.id) && Date.parse(approval.expiresAt) > now) ?? null;
}

function renderApprovalDialog(): string {
  const approval = visibleApproval();
  if (!approval) return "";
  const login = copy.login;
  const numbers = approval.choices.map((choice) => `<button class="button approval-number" data-approval-number="${choice}" ${answeringApproval ? "disabled" : ""} aria-label="${login.numberLabel} ${choice}">${choice}</button>`).join("");
  return `<div class="dialog-backdrop"><section class="process-dialog approval-dialog card" role="alertdialog" aria-modal="true" aria-labelledby="approval-title" aria-describedby="approval-text" data-approval-id="${escapeAttribute(approval.id)}">
    <header class="dialog-header"><div><h2 id="approval-title">${login.newDevice}</h2><p>${escapeHtml(approval.platformLabel)} · ${escapeHtml(approval.deviceName)}</p></div></header>
    <p class="approval-text" id="approval-text">${login.approvalHint}</p>
    <div class="approval-numbers">${numbers}</div>
    <footer class="dialog-actions"><button class="button" id="approval-later" ${answeringApproval ? "disabled" : ""}>${login.later}</button><span class="dialog-spacer"></span><button class="button danger" id="approval-decline" ${answeringApproval ? "disabled" : ""}>${login.reject}</button></footer>
  </section></div>`;
}

async function answerApproval(id: string, number: number | null): Promise<void> {
  answeringApproval = true;
  render();
  try {
    const result = await window.levik.answerApproval(id, number);
    hiddenApprovals.add(id);
    showToast(result === "approved" ? copy.login.approved : copy.login.rejected);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  } finally {
    answeringApproval = false;
    render();
  }
}

function bindApprovalDialog(): void {
  const dialog = document.querySelector<HTMLElement>(".approval-dialog");
  const id = dialog?.dataset.approvalId;
  if (!dialog || !id) return;
  dialog.querySelectorAll<HTMLButtonElement>("[data-approval-number]").forEach((button) => {
    listen(button, "click", () => void answerApproval(id, Number(button.dataset.approvalNumber)));
  });
  listen(document.getElementById("approval-decline"), "click", () => void answerApproval(id, null));
  listen(document.getElementById("approval-later"), "click", () => {
    hiddenApprovals.add(id);
    render();
  });
}

function renderSupportDialog(): string {
  if (!state) return "";
  const subscription = state.account?.subscriptions.find((item) => item.uuid === state?.selectedSubscriptionId);
  const view = accessView(state);
  return help.markup({
    version: state.appVersion,
    expired: view === "renew" || Boolean(subscription?.expireAt && Date.parse(subscription.expireAt) <= Date.now()),
    full: view === "deviceLimit" || Boolean(subscription && subscription.devicesAvailable !== false && subscription.devices.limit > 0 && subscription.devices.used >= subscription.devices.limit),
    limited: view === "limited" || subscription?.status.toLowerCase() === "limited",
    canRetry: view === "accountError" || view === "profileError" || view === "plans" || view === "trial",
  });
}

function switchSetting(name: string, help: string, key: keyof AppSettings, enabled: boolean): string {
  const mark = key === "launchAtLogin" ? glyph("power")
    : key === "autoReconnect" || key === "syncSettings" ? glyph("refresh")
    : key === "autoInstallUpdates" ? glyph("download")
    : key === "preventDnsLeaks" || key === "killSwitch" ? glyph("shield")
    : key === "useDoh" ? glyph("globe") : key === "sharePresence" ? glyph("user")
    : key === "sleepAtHome" ? glyph("home") : key === "connectionTelemetry" ? glyph("stats")
    : key === "autoConnectOnLaunch" ? icon("pulse") : key === "closeToTray" ? glyph("laptop") : glyph("settings");
  const tone = key === "killSwitch" ? "aqua" : key === "useDoh" ? "purple"
    : key === "autoInstallUpdates" || key === "autoConnectOnLaunch" || key === "autoReconnect" ? "blue" : "";
  return `<button class="setting-row pn-toggle" role="switch" aria-checked="${enabled}" data-setting="${key}" aria-label="${escapeAttribute(name)}" aria-describedby="hint-${key}">
    <span class="pn-icon ${tone}">${mark}</span>
    <span><span class="setting-name">${escapeHtml(name)}</span><span class="setting-help" id="hint-${key}">${escapeHtml(help)}</span></span>
    <span class="switch ${enabled ? "on" : ""}" aria-hidden="true"></span>
  </button>`;
}

function selectSetting(name: string, help: string, id: string, current: string, options: ReadonlyArray<readonly [string, string]>, disabled = false): string {
  const mark = id === "language" ? glyph("languages") : id === "split-tunnel-mode" ? glyph("devices") : glyph("split");
  return `<label class="setting-row pn-choice" for="${id}"><span class="pn-icon">${mark}</span>
    <span><span class="setting-name">${escapeHtml(name)}</span><span class="setting-help">${escapeHtml(help)}</span></span>
    <select class="select" id="${id}" ${disabled ? "disabled" : ""}>${options.map(([value, label]) =>
      `<option value="${value}" ${value === current ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select></label>`;
}

function statCard(iconName: IconName, value: string, name: string, duration = false, liveAttribute = ""): string {
  return `<div class="stat-card card"><div class="stat-icon">${icon(iconName)}</div><div class="stat-number" ${duration ? "data-session-duration" : liveAttribute}>${escapeHtml(value)}</div><div class="stat-name">${name}</div></div>`;
}

function bindQuickActions(): void {
  listen(document.getElementById("rail-help"), "click", () => help.open());
  listen(document.getElementById("power-action"), "click", () => document.getElementById("power-button")?.click());
  listen(document.getElementById("toggle-theme"), "click", () => {
    const theme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    void run(() => window.levik.updateSettings({ theme }));
  });
  const show = (next: QuickDialog | null) => { quickPanel = next; render(); };
  listen(document.getElementById("pause-open"), "click", () => show("pause"));
  listen(document.getElementById("mode-open"), "click", () => show("mode"));
  listen(document.getElementById("quick-close"), "click", () => show(null));
  listen(document.getElementById("quick-overlay"), "click", (event) => {
    if (event.target === event.currentTarget) show(null);
  });
  root.querySelectorAll<HTMLButtonElement>("[data-minutes]").forEach((button) => listen(button, "click", () => {
    pauseMinutes = button.dataset.minutes === "60" ? 60 : 15;
    render();
  }));
  listen(document.getElementById("pause-confirm"), "click", () => {
    show(null);
    if (state?.status === "connected" && !state.busy) void run(() => window.levik.pauseVpn(pauseMinutes));
  });
  root.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((button) => listen(button, "click", () => {
    const routingMode = button.dataset.mode;
    if (routingMode !== "global" && routingMode !== "bypassRu" && routingMode !== "blockedOnly") return;
    show(null);
    if (routingMode !== state?.settings.routingMode) void run(() => window.levik.updateSettings({ routingMode }));
  }));
  listen(document.getElementById("quick-routes"), "click", () => {
    quickPanel = null;
    panelSection = "routes";
    activeTab = "settings";
    render(false);
  });
}

function bindCommonEvents(): void {
  document.querySelectorAll<HTMLElement>("[data-tab]").forEach((button) => listen(button, "click", () => {
    const tab = button.dataset.tab;
    if (tab === "home" || tab === "servers" || tab === "stats" || tab === "profile" || tab === "devices" || tab === "settings" || tab === "drop") {
      quickPanel = null;
      activeTab = tab;
      render(false);
    }
  }));
}

function bindPageEvents(): void {
  document.querySelectorAll<HTMLElement>("[data-ip-action]").forEach(button => listen(button, "click", () => {
    const id = button.closest<HTMLElement>("[data-ip-id]")?.dataset.ipId;
    const subscription = state?.account?.subscriptions.find(item => item.uuid === id);
    if (subscription) void run(() => personalPanel.act(button.dataset, subscription, window.levik, render,
      () => showToast(panelText("Адрес скопирован", "IP address copied"))));
  }));
  listen(document.getElementById("access-retry"), "click", () => void run(() => window.levik.refreshAccount()));
  listen(document.getElementById("access-action"), "click", () => {
    const view = state && accessView(state);
    if (!view) return;
    const target = view === "trial" ? "/dashboard" : view === "deviceLimit" ? "/dashboard/devices"
      : view === "renew" || view === "disabled" ? "/dashboard/subscriptions" : "/dashboard/plans";
    void run(() => window.levik.openCabinet(target));
  });
  const advanced = document.querySelector<HTMLDetailsElement>("#advanced-settings");
  listen(advanced, "toggle", () => { if (advanced) advancedSettingsOpen = advanced.open; });
  listen(document.getElementById("dismiss-update-news"), "click", () => { updateNewsDismissed = true; render(); });
  listen(document.getElementById("guest-open"), "click", openGuestScreen);
  listen(document.getElementById("power-button"), "click", () => run(() => state?.smartAutoProbing === true || state?.status === "connected" || (state?.status === "error" && state.settings.killSwitch) ? window.levik.disconnect() : window.levik.connect()));
  listen(document.getElementById("hot-switch-reconnect"), "click", (event) => {
    const change = state?.hotSwitch;
    if (!change || change.phase === "preparing" || state?.status !== "connected") return;
    const target = change.targetServerId;
    const button = event.currentTarget instanceof HTMLButtonElement ? event.currentTarget : null;
    if (button) button.disabled = true;
    void run(async () => {
      await window.levik.disconnect();
      await window.levik.selectServer(target);
      await window.levik.connect();
    }).finally(() => { if (button?.isConnected) button.disabled = false; });
  });
  listen(document.getElementById("home-server-select"), "change", (event) => {
    const serverId = (event.target as HTMLSelectElement).value;
    if (serverId === "auto") {
      if (!state?.settings.automaticServer || state.hotSwitch?.phase === "uncertain") void run(() => window.levik.selectAutomatic());
    } else if (serverId && serverId !== manualServerId()) {
      void run(() => window.levik.selectServer(serverId));
    }
  });
  listen(document.getElementById("refresh-button"), "click", () => run(() => window.levik.refreshAccount()));
  listen(document.getElementById("ping-button"), "click", () => run(() => window.levik.pingServers()));
  serverCatalog.bind(desktopLocale, eventBindings.signal, render);
  listen(document.getElementById("auto-server-button"), "click", () => run(() => window.levik.selectAutomatic()));
  document.querySelectorAll<HTMLElement>("[data-server-id]").forEach((button) => listen(button, "click", () => run(() => window.levik.selectServer(button.dataset.serverId ?? ""))));
  document.querySelectorAll<HTMLElement>("[data-country-code]").forEach((button) => listen(button, "click", () => run(() => window.levik.selectCountry(button.dataset.countryCode ?? ""))));
  document.querySelectorAll<HTMLElement>("[data-favorite-server-id]").forEach((button) => listen(button, "click", () => {
    const currentState = state;
    const serverId = button.dataset.favoriteServerId;
    if (!currentState || !serverId) return;
    const favorites = new Set(currentState.settings.favoriteServerIds);
    // A server card covers every protocol variant of the same server.
    const groupIds = (button.dataset.favoriteGroupIds ?? serverId).split(",").filter(Boolean);
    if (groupIds.some((id) => favorites.has(id))) groupIds.forEach((id) => favorites.delete(id));
    else favorites.add(serverId);
    void run(() => window.levik.updateSettings({ favoriteServerIds: [...favorites] }));
  }));
  document.querySelectorAll<HTMLElement>("[data-subscription-id]").forEach((button) => listen(button, "click", () => run(() => window.levik.selectSubscription(button.dataset.subscriptionId ?? ""))));
  document.querySelectorAll<HTMLElement>("[data-setting]").forEach((button) => listen(button, "click", () => {
    const currentState = state;
    if (!currentState) return;
    const key = button.dataset.setting as "automaticServer" | "autoReconnect" | "autoConnectOnLaunch" | "killSwitch" | "useDoh" | "autoInstallUpdates" | "preventDnsLeaks" | "antiDpiEnabled" | "launchAtLogin" | "closeToTray" | "showTrayIcon" | "connectionTelemetry" | "syncSettings" | "sharePresence" | "sleepAtHome" | "advancedMode";
    // Choosing in Settings also answers the first-run notice.
    const patch: Partial<AppSettings> = key === "connectionTelemetry"
      ? { connectionTelemetry: !currentState.settings.connectionTelemetry, telemetryNoticeShown: true }
      : { [key]: !currentState.settings[key] };
    void run(() => window.levik.updateSettings(patch));
  }));
  listen(document.getElementById("language"), "change", (event) => {
    const language = (event.target as HTMLSelectElement).value;
    if (language === "auto" || language === "en" || language === "ru") void run(() => window.levik.updateSettings({ language }));
  });
  listen(document.getElementById("update-channel"), "change", (event) => {
    const updateChannel = (event.target as HTMLSelectElement).value;
    if (updateChannel === "stable" || updateChannel === "beta") void run(async () => {
      try { await window.levik.updateSettings({ updateChannel }); }
      finally { if (event.target instanceof HTMLSelectElement) event.target.value = state?.settings.updateChannel ?? "stable"; }
    });
  });
  listen(document.getElementById("telemetry-accept-button"), "click", () => void run(() => window.levik.updateSettings({ connectionTelemetry: true, telemetryNoticeShown: true })));
  listen(document.getElementById("telemetry-decline-button"), "click", () => void run(() => window.levik.updateSettings({ connectionTelemetry: false, telemetryNoticeShown: true })));
  listen(document.getElementById("telemetry-details-button"), "click", () => void run(() => window.levik.openExternal(TELEMETRY_DETAILS_URL)));
  listen(document.getElementById("dns-server"), "change", (event) => {
    const input = event.target as HTMLInputElement;
    const dnsServer = input.value.trim();
    void run(async () => {
      try { await window.levik.updateSettings({ dnsServer }); }
      finally { if (state) input.value = state.settings.dnsServer; }
    });
  });
  listen(document.getElementById("routing-mode"), "change", (event) => {
    const routingMode = (event.target as HTMLSelectElement).value as AppSettings["routingMode"];
    void run(() => window.levik.updateSettings({ routingMode }));
  });
  listen(document.getElementById("split-tunnel-mode"), "change", (event) => {
    const splitTunnelMode = (event.target as HTMLSelectElement).value as AppSettings["splitTunnelMode"];
    void run(() => window.levik.updateSettings({ splitTunnelMode }));
  });
  listen(document.getElementById("process-picker-button"), "click", () => void openProcessDialog());
  listen(document.getElementById("close-process-dialog"), "click", closeProcessDialog);
  listen(document.getElementById("cancel-process-dialog"), "click", closeProcessDialog);
  listen(document.getElementById("process-dialog-backdrop"), "click", (event) => {
    if (event.target === event.currentTarget) closeProcessDialog();
  });
  document.querySelectorAll<HTMLElement>("[data-process-name]").forEach((button) => listen(button, "click", () => {
    const processName = button.dataset.processName;
    if (!processName) return;
    if (pendingProcesses.has(processName)) pendingProcesses.delete(processName);
    else pendingProcesses.add(processName);
    const selected = pendingProcesses.has(processName);
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    const check = button.querySelector<HTMLElement>(".process-check");
    if (check) check.innerHTML = selected ? icon("check") : "";
  }));
  listen(document.getElementById("process-search-input"), "input", (event) => {
    processSearchQuery = (event.target as HTMLInputElement).value;
    applyProcessFilter();
  });
  listen(document.getElementById("save-process-dialog"), "click", () => void run(async () => {
    await window.levik.updateSettings({ splitTunnelProcesses: [...pendingProcesses].sort((left, right) => left.localeCompare(right)) });
    closeProcessDialog();
  }));
  listen(document.getElementById("browse-executable-button"), "click", () => void run(async () => {
    const selected = await window.levik.selectExecutable();
    if (!selected) return;
    pendingProcesses.add(selected.path ?? selected.name);
    if (!processList.some((item) => item.name.toLocaleLowerCase("en") === selected.name.toLocaleLowerCase("en"))) {
      processList = [...processList, selected].sort((left, right) => left.name.localeCompare(right.name));
    }
    render();
  }));
  document.querySelectorAll<HTMLElement>("[data-devices-subscription-id]").forEach((button) => listen(button, "click", () => {
    devicesSubscriptionId = button.dataset.devicesSubscriptionId ?? null;
    render();
  }));
  listen(document.getElementById("close-devices-dialog"), "click", closeDevicesDialog);
  listen(document.getElementById("close-devices-dialog-footer"), "click", closeDevicesDialog);
  listen(document.getElementById("devices-dialog-backdrop"), "click", (event) => {
    if (event.target === event.currentTarget) closeDevicesDialog();
  });
  document.querySelectorAll<HTMLElement>("[data-revoke-device-id]").forEach((button) => listen(button, "click", () => {
    const subscriptionId = button.dataset.revokeSubscriptionId;
    const deviceId = button.dataset.revokeDeviceId;
    if (!subscriptionId || !deviceId) return;
    const label = state?.account?.subscriptions.find((item) => item.uuid === subscriptionId)?.devices.items.find((item) => item.id === deviceId)?.label ?? copy.profile.defaultDevice;
    if (confirm(copy.profile.unlinkConfirm(label))) void run(() => window.levik.revokeDevice(subscriptionId, deviceId));
  }));
  document.querySelectorAll<HTMLElement>("[data-shield-subscription-id]").forEach((button) => listen(button, "click", () => {
    const subscriptionId = button.dataset.shieldSubscriptionId;
    if (!subscriptionId) return;
    void run(() => window.levik.setSubscriptionShield(subscriptionId, button.dataset.shieldEnabled !== "true"));
  }));
  document.querySelectorAll<HTMLElement>("[data-renew-subscription-id]").forEach((button) => listen(button, "click", () => run(() => window.levik.openCabinet("/dashboard/subscriptions"))));
  listen(document.getElementById("service-routes-button"), "click", () => run(() => window.levik.openCabinet("/dashboard/rules")));
  listen(document.getElementById("cabinet-button"), "click", () => run(() => window.levik.openCabinet("/dashboard")));
  listen(document.getElementById("home-road-cabinet-button"), "click", () => run(() => window.levik.openCabinet("/dashboard/road")));
  listen(document.getElementById("home-road-switch"), "click", () => void toggleHomeRoad());
  document.querySelectorAll<HTMLElement>("[data-announcement-link]").forEach((button) => listen(button, "click", () => {
    const url = button.dataset.announcementLink;
    if (url) void run(() => window.levik.openExternal(url));
  }));
  document.querySelectorAll<HTMLElement>("[data-dismiss-announcement]").forEach((button) => listen(button, "click", () => {
    const id = button.dataset.dismissAnnouncement;
    if (id) void run(() => window.levik.dismissAnnouncement(id));
  }));
  listen(document.getElementById("update-button"), "click", () => run(() => {
    if (state?.update.status === "downloaded") return window.levik.installUpdate();
    if (state?.update.status === "available") return window.levik.downloadUpdate();
    return window.levik.checkForUpdates();
  }));
  help.bind(eventBindings.signal);
  listen(document.getElementById("logout-button"), "click", () => {
    if (confirm(copy.profile.signOutConfirm)) void run(() => window.levik.logout());
  });
  pairingUi.bind();
}

async function beginLogin(mode: "browser" | "qr"): Promise<void> {
  loginMode = mode;
  loginWaiting = true;
  render();
  try {
    const challenge = await window.levik.login(mode === "browser");
    authorizationUri = challenge.verificationUri;
    authorizationCode = challenge.verificationCode;
    authorizationMatch = challenge.matchNumber;
    authorizationTelegramUri = challenge.telegramUri;
    approvalRequested = challenge.approvalRequested;
    if (state?.loginPending) loginSeenPending = true;
    authorizationQrSvg = mode === "qr"
      ? await QRCode.toString(challenge.verificationUri, { type: "svg", width: 232, margin: 1 })
      : null;
    render();
  } catch (error) {
    clearLoginWaiting();
    render();
    showToast(error instanceof Error ? error.message : String(error));
  }
}

function clearLoginWaiting(): void {
  loginWaiting = false;
  authorizationUri = null;
  authorizationCode = null;
  authorizationQrSvg = null;
  authorizationMatch = null;
  authorizationTelegramUri = null;
  approvalRequested = false;
  loginSeenPending = false;
}

async function openProcessDialog(): Promise<void> {
  if (!state) return;
  showProcessDialog = true;
  processDialogLoading = true;
  pendingProcesses = new Set(state.settings.splitTunnelProcesses);
  processSearchQuery = "";
  render();
  try {
    const running = await window.levik.listProcesses();
    const runningNames = new Set(running.map((item) => item.path ?? item.name));
    processList = [
      ...running,
      ...state.settings.splitTunnelProcesses
        .filter((name) => !runningNames.has(name))
        .map((name) => ({ name, path: null })),
    ];
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
    processList = [];
  } finally {
    processDialogLoading = false;
    if (showProcessDialog) render();
  }
}

function closeProcessDialog(): void {
  showProcessDialog = false;
  processDialogLoading = false;
  render();
}

async function toggleHomeRoad(): Promise<void> {
  const road = state?.homeRoad;
  if (!road || homeRoadSaving) return;
  homeRoadSaving = true;
  render();
  try {
    await run(() => window.levik.setHomeRoad(!road.enabled));
  } finally {
    homeRoadSaving = false;
    render();
  }
}

function closeDevicesDialog(): void {
  devicesSubscriptionId = null;
  render();
}

function applyProgressWidths(): void {
  document.querySelectorAll<HTMLElement>("[data-progress]").forEach((element) => {
    const value = Number(element.dataset.progress);
    element.style.width = `${Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0}%`;
  });
}

function applyProcessFilter(): void {
  const query = processSearchQuery.trim().toLocaleLowerCase("ru");
  document.querySelectorAll<HTMLElement>("[data-process-filter]").forEach((element) => {
    element.hidden = Boolean(query) && !(element.dataset.processFilter ?? "").includes(query);
  });
}

function applyServerFilter(): void {
  serverCatalog.apply(desktopLocale);
}

function snapshotRenderKey(snapshot: AppSnapshot): string {
  const { downloadBytes: _downloadBytes, uploadBytes: _uploadBytes, trafficHistory: _trafficHistory, logs: _logs, drop, ...renderedState } = snapshot;
  // Transfer progress changes many times a second: updateLiveData() writes it in place.
  const transfers = drop.transfers.map(({ doneBytes: _doneBytes, bytesPerSecond: _rate, ...rest }) => rest);
  return JSON.stringify({ ...renderedState, drop: { ...drop, transfers } });
}

function updateLiveData(): void {
  if (!state) return;
  updateTrafficHistory(root, state.trafficHistory ?? [], formatBytes, desktopLocale);
  document.querySelectorAll<HTMLElement>("[data-session-duration]").forEach((element) => {
    element.textContent = formatDuration(sessionSeconds());
  });
  const hideTotals = activeTab === "home" && state.status !== "connected";
  const download = document.querySelector<HTMLElement>("[data-download-bytes]");
  if (download) download.textContent = hideTotals ? "—" : formatBytes(state.downloadBytes);
  const upload = document.querySelector<HTMLElement>("[data-upload-bytes]");
  if (upload) upload.textContent = hideTotals ? "—" : formatBytes(state.uploadBytes);
  for (const transfer of state.drop.transfers) {
    const bar = document.querySelector<HTMLElement>(`[data-drop-progress="${CSS.escape(transfer.id)}"]`);
    if (bar) bar.style.width = `${dropPercent(transfer)}%`;
    const line = document.querySelector<HTMLElement>(`[data-drop-amount="${CSS.escape(transfer.id)}"]`);
    if (line) line.textContent = dropAmountText(transfer, desktopLocale);
  }
  dropUi.live();
  const logView = document.querySelector<HTMLElement>(".log-view");
  if (logView) {
    const previousHeight = logView.scrollHeight;
    const previousTop = logView.scrollTop;
    logView.textContent = state.logs.join("\n") || copy.stats.empty;
    logView.scrollTop = previousTop <= 4 ? 0 : previousTop + logView.scrollHeight - previousHeight;
  }
}

async function run(operation: () => Promise<unknown>): Promise<void> {
  try {
    await operation();
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error));
  }
}

function showToast(message: string): void {
  const toast = requiredElement("toast");
  // Electron prefixes errors from the main process with the IPC channel name.
  toast.textContent = message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "");
  toast.classList.add("visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 4_500);
}

function selectedServer(): TunnelServer | null {
  return state?.servers.find((server) => server.id === state?.selectedServerId) ?? null;
}

function sessionSeconds(): number {
  return state?.sessionStartedAt ? Math.max(0, Math.floor((Date.now() - state.sessionStartedAt) / 1_000)) : 0;
}

function statusTitle(status: AppSnapshot["status"]): string {
  return copy.status[status];
}

function serverProtocol(server: TunnelServer): string {
  const protocol = typeof server.outbound.protocol === "string" ? server.outbound.protocol.toLowerCase() : "vpn";
  if (protocol === "hysteria" || protocol === "hysteria2" || protocol === "hy2") return "Hysteria 2";
  if (protocol === "vless") {
    const security = isRecord(server.outbound.streamSettings) && typeof server.outbound.streamSettings.security === "string"
      ? server.outbound.streamSettings.security
      : null;
    return security?.toLowerCase() === "reality" ? "VLESS · Reality" : "VLESS";
  }
  if (protocol === "trojan") return "Trojan";
  if (server.tuic) return "TUIC v5";
  return protocol.toUpperCase();
}

function countryLabel(countryCode: string | null): string {
  return countryCode?.toUpperCase() || "Levik VPN";
}

function countryFlagSvg(countryCode: string | null): string {
  const normalized = countryCode?.trim().toUpperCase() ?? "";
  const shapes: Readonly<Record<string, string>> = {
    EE: '<path fill="#0072ce" d="M0 0h24v5.34H0z"/><path fill="#1a1a1a" d="M0 5.33h24v5.34H0z"/><path fill="#fff" d="M0 10.66h24V16H0z"/>',
    DE: '<path fill="#1a1a1a" d="M0 0h24v5.34H0z"/><path fill="#d00" d="M0 5.33h24v5.34H0z"/><path fill="#ffce00" d="M0 10.66h24V16H0z"/>',
    NL: '<path fill="#ae1c28" d="M0 0h24v5.34H0z"/><path fill="#fff" d="M0 5.33h24v5.34H0z"/><path fill="#21468b" d="M0 10.66h24V16H0z"/>',
    FI: '<path fill="#fff" d="M0 0h24v16H0z"/><path fill="#003580" d="M0 6h24v4H0zM7 0h4v16H7z"/>',
    FR: '<path fill="#0055a4" d="M0 0h8v16H0z"/><path fill="#fff" d="M8 0h8v16H8z"/><path fill="#ef4135" d="M16 0h8v16h-8z"/>',
    GB: '<path fill="#012169" d="M0 0h24v16H0z"/><path stroke="#fff" stroke-width="3.2" d="m0 0 24 16M24 0 0 16"/><path stroke="#c8102e" stroke-width="1.6" d="m0 0 24 16M24 0 0 16"/><path stroke="#fff" stroke-width="5" d="M12 0v16M0 8h24"/><path stroke="#c8102e" stroke-width="3" d="M12 0v16M0 8h24"/>',
    US: '<path fill="#fff" d="M0 0h24v16H0z"/><path stroke="#b22234" stroke-width="2.45" stroke-dasharray="2.45 2.45" d="M0 1.2h24M0 6.1h24M0 11h24M0 15.9h24"/><path fill="#3c3b6e" d="M0 0h10.5v8.6H0z"/><path fill="#fff" d="m2 2 .4 1.2h1.3l-1 .7.4 1.2L2 4.4.9 5.1l.4-1.2-1-.7H1.6zM7 2l.4 1.2h1.3l-1 .7.4 1.2L7 4.4l-1.1.7.4-1.2-1-.7h1.3z"/>',
    SG: '<path fill="#ef3340" d="M0 0h24v8H0z"/><path fill="#fff" d="M0 8h24v8H0z"/><path fill="#fff" fill-rule="evenodd" d="M7 1.4a3 3 0 1 0 0 5.2 2.4 2.4 0 1 1 0-5.2"/>',
    SE: '<path fill="#006aa7" d="M0 0h24v16H0z"/><path fill="#fecc00" d="M0 6h24v4H0zM7 0h4v16H7z"/>',
    CH: '<path fill="#d52b1e" d="M0 0h24v16H0z"/><path fill="#fff" d="M10 3h4v10h-4zM7 6h10v4H7z"/>',
    PL: '<path fill="#fff" d="M0 0h24v8H0z"/><path fill="#dc143c" d="M0 8h24v8H0z"/>',
    LV: '<path fill="#9e3039" d="M0 0h24v16H0z"/><path fill="#fff" d="M0 6.4h24v3.2H0z"/>',
    RU: '<path fill="#fff" d="M0 0h24v5.34H0z"/><path fill="#0039a6" d="M0 5.33h24v5.34H0z"/><path fill="#d52b1e" d="M0 10.66h24V16H0z"/>',
    JP: '<path fill="#fff" d="M0 0h24v16H0z"/><circle fill="#bc002d" cx="12" cy="8" r="4.4"/>',
    CA: '<path fill="#d80621" d="M0 0h5v16H0zM19 0h5v16h-5z"/><path fill="#fff" d="M5 0h14v16H5z"/><path fill="#d80621" d="m12 2 1 2 2-.8-.6 2.2 2 .8-2 1.5 1.2 1.8-2.5-.3.3 3.3h-2.8l.3-3.3-2.5.3 1.2-1.8-2-1.5 2-.8-.6-2.2 2 .8z"/>',
    TR: '<path fill="#e30a17" d="M0 0h24v16H0z"/><circle fill="#fff" cx="10" cy="8" r="4.2"/><circle fill="#e30a17" cx="11.5" cy="8" r="3.4"/><path fill="#fff" d="m15.2 5.8.6 1.4 1.5.1-1.2 1 .4 1.5-1.3-.8-1.3.8.4-1.5-1.2-1 1.5-.1z"/>',
  };
  const shape = shapes[normalized];
  if (shape) return `<svg class="country-flag" viewBox="0 0 24 16" focusable="false">${shape}</svg>`;
  const label = /^[A-Z]{2}$/.test(normalized) ? normalized : "VPN";
  return `<svg class="country-flag" viewBox="0 0 24 16" focusable="false"><rect width="24" height="16" fill="#245fba"/><text x="12" y="10.7" text-anchor="middle" fill="#fff" font-size="6" font-family="Segoe UI, sans-serif" font-weight="700">${label}</text></svg>`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const rest = seconds % 60;
  return [hours, minutes, rest].map((n) => String(n).padStart(2, "0")).join(":");
}

function formatBytes(bytes: number): string {
  const [b, kb, mb, gb] = copy.stats.byteUnits;
  const decimal = (n: number) => desktopLocale === "ru" ? n.toFixed(1).replace(".", ",") : n.toFixed(1);
  if (bytes < 1024) return `${bytes} ${b}`;
  if (bytes < 1024 ** 2) return `${decimal(bytes / 1024)} ${kb}`;
  if (bytes < 1024 ** 3) return `${decimal(bytes / 1024 ** 2)} ${mb}`;
  return `${decimal(bytes / 1024 ** 3)} ${gb}`;
}

function requiredElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

function escapeAttribute(value: string): string {
  return escapeHtml(value.replace(/[\r\n]/g, ""));
}

type IconName = "chevron" | "shield" | "home" | "servers" | "stats" | "profile" | "power" | "refresh" | "server" | "clock" | "download" | "upload" | "support" | "logout" | "login" | "external" | "process" | "close" | "check" | "search" | "star" | "pulse" | "browse" | "save" | "devices" | "unlink" | "renew" | "update" | "install" | "qr" | "link" | "remote";

function icon(name: IconName): string {
  const paths: Record<IconName, string> = {
    chevron: '<path d="m6 9 6 6 6-6"/>',
    shield: '<path d="M12 3 4.8 6v4.8c0 4.5 2.9 7.5 7.2 9.3 4.3-1.8 7.2-4.8 7.2-9.3V6z"/><path d="m8.4 12 2.2 2.2 5-5"/>',
    home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/>',
    servers: '<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01M12 7h5M12 17h5"/>',
    stats: '<path d="M4 19V9M10 19V4M16 19v-7M22 19H2"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.7-4.1 3.4-6 8-6s7.3 1.9 8 6"/>',
    power: '<path d="M12 2v10"/><path d="M6.7 5.8a9 9 0 1 0 10.6 0"/>',
    refresh: '<path d="M20 6v5h-5"/><path d="M19 11a8 8 0 1 0 .2 5"/>',
    server: '<rect x="4" y="4" width="16" height="6" rx="2"/><rect x="4" y="14" width="16" height="6" rx="2"/><path d="M8 7h.01M8 17h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    download: '<path d="M12 3v13M7 11l5 5 5-5M5 21h14"/>',
    upload: '<path d="M12 21V8M7 13l5-5 5 5M5 3h14"/>',
    support: '<circle cx="12" cy="12" r="9"/><path d="M8.5 9a3.5 3.5 0 1 1 5.5 2.9c-1.4 1-2 1.5-2 3.1M12 18h.01"/>',
    logout: '<path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H9"/>',
    login: '<path d="M14 5h5v14h-5M10 8l-4 4 4 4M6 12h9"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6H5V6h6"/>',
    process: '<rect x="3" y="4" width="18" height="15" rx="2"/><path d="M3 9h18M8 22h8M12 19v3"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    pulse: '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
    browse: '<path d="M3 7h7l2 2h9v10H3z"/><path d="M3 7V5h7l2 2"/>',
    save: '<path d="M5 3h12l2 2v16H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
    devices: '<rect x="3" y="5" width="13" height="10" rx="2"/><path d="M8 19h3M9.5 15v4M19 8h2v11h-7v-2"/>',
    unlink: '<path d="m9 15-2 2a3 3 0 0 1-4-4l3-3a3 3 0 0 1 4-.2M15 9l2-2a3 3 0 1 1 4 4l-3 3a3 3 0 0 1-4 .2M8 8l8 8"/>',
    renew: '<path d="M20 7v5h-5"/><path d="M19 12a7 7 0 1 0-2 5"/><path d="M12 8v4l3 2"/>',
    update: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
    install: '<path d="M12 3v11M8 10l4 4 4-4"/><rect x="4" y="17" width="16" height="4" rx="1"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M15 14h2v2h-2zM19 14h2v4h-2zM14 19h4v2h-4zM20 20h1v1h-1z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1"/>',
    remote: '<rect x="7" y="2" width="10" height="20" rx="3"/><circle cx="12" cy="8" r="2"/><path d="M10 14h.01M14 14h.01M10 17h.01M14 17h.01"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}
