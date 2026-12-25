import { personalFields, personalOrder, personalCheckout, personalMethods } from "../desktop-core/shared/personalIp";
import { checkSite, routeExplanation, serviceResult } from "../desktop-core/main/platform/serviceCheck";
import { tryAlternative, repairResult } from "../desktop-core/main/platform/connectionRepair";
import { SiteTrial, type SiteTrialContext } from "../desktop-core/main/platform/siteTrial";
import type { SiteRequest, SiteTrialAction } from "../desktop-core/shared/serviceCheck";
import { publicIp } from "./vpn/externalPool";
import { accessView, preferredSubscription } from "../desktop-core/shared/access";
import { canManualHotSwitch, mainServerSourceKey, selectMain } from "../desktop-core/main/vpn/manualHotSwitch";
import { GuestConnection } from "./vpn/guestConnection";
import { guestInterface, parseGuestInvitation } from "./vpn/guestSession";
import { ServiceRouteState } from "./vpn/serviceRouteState";
import { validateServiceRouteConfig } from "./vpn/serviceRouteTransport";
import { parseServiceRoutePolicy, serviceExitForServer, serviceServerKey, compiledServiceRoutes, rememberAutomaticMain, type ServiceRouteStatus } from "./vpn/serviceRoutes";
import { app, net } from "electron";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { platform, release } from "node:os";
import { preferredDesktopLocale, type DesktopLocale } from "../desktop-core/shared/locale";
import { nativeMessages } from "./nativeLocale";
import type {
  AccountSummary,
  AppAnnouncement,
  AppSettings,
  AppSnapshot,
  AppTab,
  ApprovalAnswerResult,
  CabinetTarget,
  DiagnosisAction,
  HomeRoadSnapshot,
  DiagnosisSummary,
  DevicePairing,
  DevicePairingStatus,
  LoginChallenge,
  PendingApproval,
  TunnelServer,
  TuicEndpoint,
} from "../shared/contracts";
import { isAuthenticationRejected, MobileApiClient, MobileApiError } from "./api/mobileApiClient";
import { DropEngine } from "./platform/levikDrop/engine";
import type { DropApi } from "./platform/levikDrop/engine";
import { markDownloaded } from "./macos/downloadMark";
import type { DropAnswer, DropControl } from "../shared/drop";
import type { AuthChallengeResponse, MobileAccountResponse, RoadExitResponse } from "./api/models";
import { DeviceIdentity } from "./security/deviceIdentity";
import type { SerializedIdentity } from "./security/deviceIdentity";
import { RequestSigner } from "./security/requestSigner";
import { SecureStore } from "./security/secureStore";
import { decryptTunnelProfile, prepareTunnelProfile, ruleRoutingKey } from "./vpn/tunnelProfile";
import type { PreparedTunnelProfile } from "./vpn/tunnelProfile";
import { buildXrayConfig } from "./vpn/xrayConfig";
import { XrayManager } from "./vpn/xrayManager";
import { measureServerLatencies, extractServerEndpoint, retainedEndpointPings } from "./vpn/serverPinger";
import { TunnelPings } from "../desktop-core/main/vpn/tunnelPings";
import { EXTERNAL_AUTO_ID, retainExternalPool, removeDesktopExternalPool, findExternalServer } from "./vpn/externalPool";
import { openRouteProbe, measureRouteCandidates, measuredRouteUsable, type RouteMeasurement, type RouteProbeCandidate } from "./vpn/routeProbe";
import type { LiveAutoUpdate } from "./vpn/smartAutoLiveRuntime";
import { FAILED_TRAFFIC_CHECK_MS, isTunnelHealthy, measureTraffic } from "./vpn/tunnelHealth";
import {
  agedLoad,
  LOAD_FORGET_MS,
  nextRung,
  overloadMoveDue,
  ProtocolHistoryStore,
  protocolLabel,
  rankSmart,
  smartScore,
  spreadSeed,
  recordFailure,
  recordSuccess,
  silenceMeansDown,
  SmartLadder,
  TunnelFreezeDetector,
  rankingLatency,
  relayHosts,
  verdictOf,
  type ProtocolHistory,
  type RankedServer,
  type SmartCandidate,
} from "./vpn/smartAuto";
import { DnsLeakProtection } from "./macos/protection";
import { MacKillSwitch } from "./macos/protection";
import { macHelper } from "./macos/helperClient";
import { normalizeApplicationRule } from "./macos/processes";
import { isIP } from "node:net";
import { join } from "node:path";
import { bundledReleaseNotes } from "../desktop-core/main/updateNews";
import { releaseNotesText, releaseSummary } from "../desktop-core/shared/releaseNotes";
import { AppUpdater } from "./update/appUpdater";
import { releaseInstallId } from "./update/releaseControl";
import { defaultRouteNetworkType } from "./macos/networkType";
import { helperStartFailure, protocolOf } from "./telemetry/codes";
import { ConnectionTelemetry } from "./telemetry/connectionTelemetry";
import { DiskLog } from "./diagnostics/diskLog";
import { createSupportNote, MAX_SUPPORT_NOTE_BYTES, supportNoteText } from "./diagnostics/supportNote";
import { supportReportText } from "./diagnostics/supportReport";
import type { AttemptCause, AttemptStage, EndBy, PowerState, SessionSettings, SessionTrigger } from "./telemetry/sessionRecorder";
import { cabinetFallbackUrl, isAllowedExternalUrl, isHandoffUrl } from "./platform/links";
import { normalizeActivationCode, normalizePairingCode, parseDevicePairing, parseDevicePairingStatus } from "./platform/devicePairing";
import { serviceEndpoints, ServiceEndpointsStore, websiteHosts } from "./platform/serviceEndpoints";
import { RoutingAssetsStore } from "../desktop-core/main/platform/routingAssets";
import { TrafficHistory } from "../desktop-core/main/platform/trafficHistory";
import { createRoadKey, HomeRoadExit, isHomeRoadServer, parseRoadExit, roadKeyFrom, type RoadKey } from "./platform/homeRoad";
import { DEFAULT_API_ORIGIN } from "./api/apiEndpoints";
import { parseAccountNotices } from "./platform/accountNotices";
import { beaconFresh, HomeSleepPolicy, localAddresses, parseSighting, protects, scanHomes } from "./platform/levikHome";
import type { HomeAction, HomeBeacon, VerifiedHome } from "./platform/levikHome";
import { expiryNotices, NoticeState } from "./platform/notices";
import type { AppNotice } from "./platform/notices";
import {
  flagEnabled,
  currentAdvice,
  currentDisabledProtocols,
  currentSniTransportHints,
  currentXhttpMuxHosts,
  type OperatorProtocolRestrictions,
  mergeFetched,
  RemoteConfigClient,
  RemoteConfigStore,
  visibleAnnouncements,
} from "./platform/remoteConfig";
import { transportSniMatches, usesRemoteTlsFragment } from "../desktop-core/main/vpn/transportPolicy";
import type { StoredRemoteConfig } from "./platform/remoteConfig";
import {
  currentQuality,
  currentRouteResource,
  LIVE_LOAD_CONNECTED_EVERY_MS,
  LIVE_LOAD_MAX_AGE_MS,
  LiveLoadClient,
  mergeLiveLoad,
  type LiveLoad,
} from "./platform/liveLoad";
import { dnsProviderFor,
  parsePending,
  parseSettingsDocument,
  portableSettings,
  remotePatch,
  syncedChanges,
  withoutConfirmed,
} from "./platform/settingsSync";
import type { SyncedSettings } from "./platform/settingsSync";
import { LiveEvents, presenceReport, samePresence } from "./platform/liveEvents";
import type { LiveEvent, PresenceReport } from "./platform/liveEvents";
import { isAccountHint, isApprovalAnswer, isTelegramLink, matchNumber, parseApprovals } from "./platform/loginApproval";
import {
  canonicalNodeList,
  isCanonicalNodeList,
  nodeIdForServer,
  nodeIdForEndpoint,
  nodeIdForHost,
  serverSyncEndpoint,
  nodeLoadForServer,
  parseNodeList,
  reconcileFavorites,
  serversByNode,
  unionNodeLists,
} from "./platform/favoriteNodes";
import { avoidMaintenance, IdleMeter, maintenanceFor, maintenanceMove } from "./platform/maintenance";
import { countryServers } from "../shared/serverGroups";
import { captivePortal, checkServices, diagnosisSummary, diagnosisVerdict, parseDiagnoseReport, vpnPhase } from "./platform/diagnosis";
import {
  allowedFromFamily,
  createReplyKey,
  openReply,
  parseDeliveredCommands,
  parseIssuedCommands,
  parseRemoteDevices,
  sealForReply,
} from "./platform/remoteCommands";
import type { DeliveredCommand } from "./platform/remoteCommands";
import { isFinalState, isRemoteCommand, REMOTE_COMMAND_LABELS } from "../shared/remote";
import type { RemoteCommand, RemoteSnapshot } from "../shared/remote";
import type { KeyObject } from "node:crypto";

interface AppControllerEvents {
  changed: [snapshot: AppSnapshot];
  updateInstalling: [];
  notify: [notice: AppNotice];
  navigate: [tab: AppTab];
}

const BACKGROUND_TICK_MS = 5 * 60_000;
/** Levik Home: how often to listen for the home router while awake with the VPN on, asleep, or with it off. */
const HOME_TICK_MS = 60_000;
const HOME_CONNECTED_SCAN_MS = 2 * 60_000;
const HOME_IDLE_SCAN_MS = 10 * 60_000;
/** How often a connected app checks whether its server goes into maintenance. */
const MAINTENANCE_CHECK_MS = 15_000;
/** While the current node is full, its load is asked for this often to confirm it. */
const FULL_NODE_RECHECK_MS = 2 * 60_000;
/** Smart Auto waits for the routes to settle before its download. */
const TRAFFIC_CHECK_DELAY_MS = 1_500;
/** A new automatic session measures again when the last direct pings are older than this. */
const PROTOCOL_RESTRICTED_RU = "Этот протокол временно недоступен в текущей сети. Выберите другой сервер.";
const PROTOCOL_RESTRICTED_EN = "This protocol is temporarily unavailable on the current network. Choose another server.";
const LATENCY_FRESH_MS = 2 * 60_000;
/** An automatic connection that does not start tries at most this many servers in all. */
const MAX_AUTOMATIC_CONNECT_SERVERS = 3;
/** A failed check after a freeze alarm is repeated after this pause before the connection moves. */
const TRAFFIC_RECHECK_MS = 20_000;
/** After the remote list was shown, events keep it current this long. */
const REMOTE_WATCH_MS = 10 * 60_000;
const MAX_HANDLED_COMMANDS = 200;
const ACCOUNT_CHECK_INTERVAL_MS = 6 * 60 * 60_000;
const SETTINGS_SYNC_INTERVAL_MS = 30 * 60_000;
const SETTINGS_PUSH_DELAY_MS = 1_500;
/** The server forgets a device three minutes after its last report. */
const PRESENCE_REFRESH_MS = 2 * 60_000;
const PRESENCE_DEBOUNCE_MS = 1_500;
const LINK_REFRESH_INTERVAL_MS = 30_000;
/** Signed host list: checked twice a day, and at most once a minute when every host fails. */
const ENDPOINTS_REFRESH_MS = 12 * 60 * 60_000;
const ENDPOINTS_RETRY_MS = 60_000;
/** «Дорога домой»: the exit's relay token is renewed long before its 30 days run out. */
const HOME_ROAD_REFRESH_MS = 6 * 60 * 60_000;

const DEFAULT_SETTINGS: AppSettings = {
  language: "auto",
  updateChannel: "stable",
  advancedMode: false,
  routingMode: "global",
  automaticServer: true,
  autoReconnect: true,
  killSwitch: true,
  useDoh: true,
  autoInstallUpdates: false,
  dnsServer: "1.1.1.1",
  theme: "system",
  launchAtLogin: false,
  autoConnectOnLaunch: false,
  closeToTray: true,
  showTrayIcon: true,
  preventDnsLeaks: true,
  favoriteServerIds: [],
  favoriteNodes: null,
  antiDpiEnabled: false,
  antiDpiPackets: "tlshello",
  antiDpiLength: "100-200",
  antiDpiInterval: "10-20",
  splitTunnelMode: "off",
  splitTunnelProcesses: [],
  connectionTelemetry: true,
  telemetryNoticeShown: false,
  syncSettings: true,
  sharePresence: true,
  sleepAtHome: true,
};

const SETTINGS_SCHEMA_VERSION = 3;

type PersistedSettings = Partial<AppSettings> & {
  settingsSchemaVersion?: number;
};

export class AppController extends EventEmitter<AppControllerEvents> {
  private readonly secureStore = new SecureStore((name) => this.addLog(`Защищённое хранилище: файл ${name} повреждён и сброшен`));
  private readonly serviceRouteState = new ServiceRouteState(this.secureStore);
  private readonly routeTrial = new SiteTrial(this.secureStore);
  private readonly xray = new XrayManager();
  private readonly dnsLeakProtection = new DnsLeakProtection();
  private readonly killSwitch = new MacKillSwitch();
  private normalStopTail: Promise<void> = Promise.resolve();
  private readonly guestConnection = new GuestConnection({
    interfaceFor: (host) => { guestInterface(host); return host; },
    enableProtection: async () => { await this.normalStopTail; await this.homeRoad.stop(); await this.killSwitch.enable(); await this.dnsLeakProtection.enable(); },
    protectionActive: () => this.killSwitch.isActive(),
    start: async (config, host, current) => {
      if (!current()) return;
      await this.xray.start(config, undefined, host);
      if (!current()) await this.xray.stop();
    },
    allowTunnel: () => this.killSwitch.allowTunnel(),
    healthy: () => this.xray.isHealthy(),
    stop: () => this.xray.stop(),
    releaseProtection: async () => { await this.dnsLeakProtection.disable(); await this.killSwitch.disable(); },
    changed: (guest, detail) => {
      this.patch({ guest, status: !guest ? "disconnected" : guest.phase === "connecting" ? "connecting" : guest.phase === "connected" ? "connected" : "error",
        statusDetail: detail, busy: guest?.phase === "connecting",
        sessionStartedAt: guest?.phase === "connected" ? Date.now() : null });
    },
  });
  private readonly homeRoad = new HomeRoadExit({
    xrayPath: () => this.xray.executablePath(),
    log: (line) => this.diskLog?.write(line),
    roadKey: () => this.homeRoadKey(),
  });
  private homeRoadAvailable = false;
  private homeRoadKeyPair: Promise<RoadKey> | null = null;
  private homeRoadChain: Promise<void> = Promise.resolve();
  private lastHomeRoadAt = 0;
  private readonly updater: AppUpdater | null;
  private announcedUpdateVersion: string | null = null;
  private identity!: DeviceIdentity;
  private api!: MobileApiClient;
  private accessToken: string | null = null;
  private profile: PreparedTunnelProfile | null = null;
  private lastServiceRouteReport: string | null = null;
  private lastServiceRouteReportAt = 0;
  private serviceRoutesRetry: ReturnType<typeof setTimeout> | null = null;
  private serviceRoutesApplying: Promise<void> | null = null;
  private serviceRoutesRollback = false;
  private loginGeneration = 0;
  private reconnectAttempts = 0;
  private lastConfig: Record<string, unknown> | null = null;
  private manualSelection = 0;
  private manualServerWrite = Promise.resolve();
  private readonly installedMainSources = new WeakMap<Record<string, unknown>, ReadonlyMap<string, string>>();
  private lastTuic: TuicEndpoint | undefined;
  private lastTrustTunnel: TunnelServer["trustTunnel"];
  private lockdownActive = false;
  private trafficDownloadOffset = 0;
  private trafficUploadOffset = 0;
  private lastRawDownload = 0;
  private lastRawUpload = 0;
  private pingPromise: Promise<void> | null = null;
  /** When [serverLatencies] were last measured outside the tunnel; 0 when never. */
  private latenciesMeasuredAt = 0;
  private endpointLatencies: Record<string, number | null> = {};
  private endpointNetwork: string | null = null;
  private readonly tunnelPings = new TunnelPings();
  private routeMeasurements: Record<string, RouteMeasurement> = {};
  private routeMeasurementKeys: Record<string, string> = {};
  private routeMeasurementNetwork: string | null = null;
  private routeProbeAbort: AbortController | null = null;
  private connectionIntent = 0;
  /** Smart Auto, docs/app-platform.md: which protocols carried traffic on which network. */
  private readonly protocolHistory = new ProtocolHistoryStore(join(app.getPath("userData"), "smart-auto.json"));
  private readonly smartLadder = new SmartLadder();
  private readonly freezeDetector = new TunnelFreezeDetector();
  /** The running traffic check; a newer one replaces it. */
  private trafficCheck: symbol | null = null;
  private climbingLadder = false;
  private resumePromise: Promise<void> | null = null;
  /**
   * Between the system's suspend and resume. Maintenance wakes still run timers
   * with the network half up, so nothing automatic may judge or move the tunnel.
   */
  private systemAsleep = false;
  /** The server that last carried this connection; cleared when the VPN is turned off. */
  private lastWorkingServerId: string | null = null;
  /** Account rule checks run one at a time, so one change reconnects once. */
  private accountRulesRun: Promise<void> = Promise.resolve();
  private diagnosisPromise: Promise<DiagnosisSummary> | null = null;
  private diagnosisGeneration = 0;
  private repairTarget: string | null = null;
  private repairAllowed: (() => boolean) | null = null;
  private lastDiagnosis: { at: number; summary: DiagnosisSummary } | null = null;
  private killSwitchHealthTimer: ReturnType<typeof setInterval> | null = null;
  private killSwitchHealthCheckRunning = false;
  private readonly telemetry = new ConnectionTelemetry(join(app.getPath("userData"), "telemetry"), {
    platform: "macos",
    app: app.getVersion(),
    os: macosMajorVersion(),
  });
  private diskLog: DiskLog | null = null;
  private readonly remoteConfig = new RemoteConfigClient("macos", app.getVersion());
  private readonly remoteConfigStore = new RemoteConfigStore(join(app.getPath("userData"), "remote-config.json"));
  private readonly endpointsStore = new ServiceEndpointsStore(join(app.getPath("userData"), "service-endpoints.json"));
  private readonly routingAssets = new RoutingAssetsStore(join(app.getPath("userData"), "routing-assets.json"));
  private readonly trafficHistory = new TrafficHistory(join(app.getPath("userData"), "traffic-history.json"));
  private remoteStored: StoredRemoteConfig | null = null;
  private operatorProtocolRestrictions: OperatorProtocolRestrictions | null = null;
  private readonly tunnelProtocols = new WeakMap<Record<string, unknown>, ReadonlySet<string>>();
  private readonly tunnelFragmentHosts = new WeakMap<Record<string, unknown>, readonly string[]>();
  private protocolSwitching = false;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private pauseDisconnect: Promise<void> | null = null;
  /** Node load, full nodes and quality, docs/app-platform.md "Node load". */
  private readonly liveLoadClient = new LiveLoadClient("macos", app.getVersion());
  private liveLoad: LiveLoad | null = null;
  private liveLoadRefresh: Promise<void> | null = null;
  private nextConnectedLoadAt = 0;
  /** Since when each server's node has been reported full, by server id. */
  private readonly fullSince = new Map<string, number>();
  private lastOverloadMoveAt: number | null = null;
  private overloadMoving = false;
  private remoteRefresh: Promise<void> | null = null;
  private readonly notices = new NoticeState(join(app.getPath("userData"), "notices.json"));
  private settingsRevision = 0;
  /** Whether this computer's favourites were joined with the account's list (favoriteNodes.ts). */
  private favoritesJoined = false;
  private favoriteReconciledLocal = new Set<string>();
  private reconcilingFavorites = false;
  private pendingSync: SyncedSettings = {};
  private settingsSyncChain: Promise<void> = Promise.resolve();
  private settingsPushTimer: ReturnType<typeof setTimeout> | null = null;
  private backgroundTimer: ReturnType<typeof setInterval> | null = null;
  private homeTimer: ReturnType<typeof setInterval> | null = null;
  private readonly homePolicy = new HomeSleepPolicy();
  private homeChain: Promise<void> = Promise.resolve();
  /** The server's answer per home for the window it was given in. */
  private readonly homeAnswers = new Map<string, { window: number; home: VerifiedHome | null }>();
  /** The computer's addresses when the VPN fell asleep: another network means it left home. */
  private homeAddresses: string | null = null;
  private lastHomeScanAt = 0;
  private maintenanceTimer: ReturnType<typeof setInterval> | null = null;
  private maintenanceMoving = false;
  private commandChain: Promise<void> = Promise.resolve();
  private readonly handledCommands = new Set<string>();
  private noticeChain: Promise<void> = Promise.resolve();
  private readonly shownNotices = new Set<string>();
  /** Private keys of diagnostics requests sent from here, by command id. */
  private readonly replyKeys = new Map<string, KeyObject>();
  private remoteWatchedUntil = 0;
  private readonly idleMeter = new IdleMeter();
  private liveEvents: LiveEvents | null = null;
  private drop: DropEngine | null = null;
  /** What the server holds for this computer; null when it holds nothing. */
  private sentPresence: PresenceReport | null = null;
  private sentPresenceAt = 0;
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  private approvalsTimer: ReturnType<typeof setTimeout> | null = null;
  private presenceKeepalive: ReturnType<typeof setInterval> | null = null;
  private presenceChain: Promise<void> = Promise.resolve();
  private lastAccountCheckAt = 0;
  private lastSettingsSyncAt = 0;
  private lastLinkRefreshAt = 0;
  private nextAttemptCause: AttemptCause = "initial";
  private unhealthyExit = false;
  private state: AppSnapshot = {
    appVersion: app.getVersion(),
    tab: "home",
    status: "disconnected",
    statusDetail: null,
    sessionAvailable: false,
    account: null,
    servers: [],
    serverLatencies: {},
    serverMaintenance: {},
    serverLoad: {},
    remote: { devices: [], commands: [], notes: {}, loadedAt: null },
    drop: {
      available: false, loadedAt: null, currentDevice: null, devices: [], transfers: [], quota: null,
      limits: { maxFiles: 20, maxBytes: 2 * 1024 ** 3 }, folder: app.getPath("downloads"), error: null,
    },
    selectedServerId: null,
    selectedSubscriptionId: null,
    settings: DEFAULT_SETTINGS,
    sessionStartedAt: null,
    downloadBytes: 0,
    uploadBytes: 0,
    logs: [],
    busy: true,
    update: { status: "idle", version: null, progress: null, message: null },
    announcements: [],
    pendingApprovals: [],
    loginPending: false,
    settingsSyncedAt: null,
    homeRoad: null,
  };

  private get noticeCopy() { return nativeMessages(this.uiLocale()).notices; }

  constructor(private readonly locale: DesktopLocale = "ru") {
    super();
    this.xray.serviceRoutes.configureSmartAuto({
      controls: () => {
        const disabled = this.disabledProtocols();
        return Object.fromEntries(this.state.servers.map((server) => {
          const now = Date.now(), resource = this.routeResource(server, now);
          const exit = this.profile?.serviceRoutes ? serviceExitForServer(this.profile.serviceRoutes, server) : null;
          return [server.id, { eligible: !disabled.has(protocolOf(server)) && !isHomeRoadServer(server.name) && (!exit || exit.state === "enabled")
            && !maintenanceFor(this.maintenanceWindows(), nodeIdForServer(server), now),
            state: resource?.state ?? "unknown", resourceHeadroom: resource?.resourceHeadroom ?? null,
            ...(resource?.id ? { routeId: resource.id } : {}) }];
        }));
      },
      canTransfer: () => this.state.settings.automaticServer && this.state.status === "connected" && !this.systemAsleep,
      networkKey: () => this.protocolHistory.networkKey(),
      report: (update) => this.smartAutoLiveChanged(update),
    });
    this.homeRoad.on("status", (status, detail) => {
      if (status === "error" && detail) this.addLog(`Дорога домой: ${detail}`);
      this.patch({ homeRoad: this.homeRoadSnapshot() });
    });
    try {
      this.updater = new AppUpdater(() => releaseInstallId(this.identity.deviceId()), () => this.uiLocale(), () => this.state.settings.updateChannel ?? "stable");
      this.updater.on("changed", (update) => this.patch({ update }));
      this.updater.on("available", (version) => {
        if (this.state.settings.autoInstallUpdates) this.preloadUpdate();
        else this.announceUpdate(version);
      });
    } catch (error) {
      this.updater = null;
      this.state.update = { status: "error", version: null, progress: null, message: `Модуль обновлений недоступен: ${messageOf(error)}` };
    }
  }

  uiLocale(): DesktopLocale {
    return preferredDesktopLocale(this.state.settings.language, this.locale);
  }

  async initialize(): Promise<void> {
    this.diskLog = new DiskLog(join(app.getPath("userData"), "logs"));
    this.diskLog.write(`Levik VPN ${app.getVersion()} started on macOS ${macosMajorVersion()}`);
    this.identity = await this.loadIdentity();
    // Signed hosts from the last run first, so a blocked domain is not even tried.
    await Promise.all([this.endpointsStore.load(), this.routingAssets.load(), this.trafficHistory.load().catch(() => {})]);
    this.patch({ trafficHistory: this.trafficHistory.history() });
    this.api = new MobileApiClient(
      process.env.LEVIK_API_ORIGIN ?? DEFAULT_API_ORIGIN,
      new RequestSigner(this.identity),
      app.getVersion(),
      () => this.endpointsStore.refresh(ENDPOINTS_RETRY_MS),
      () => this.uiLocale(),
    );
    this.bindCoreEvents();
    this.liveEvents = new LiveEvents(
      (signal) => this.api.openEvents(this.requireToken(), signal),
      isAuthenticationRejected,
    );
    this.liveEvents.on("event", (event) => this.handleLiveEvent(event));
    this.drop = new DropEngine({
      api: this.dropApi(),
      secrets: this.secureStore,
      statePath: join(app.getPath("userData"), "levikdrop", "state.json"),
      platform: "macos",
      locale: this.uiLocale(),
      defaultFolder: app.getPath("downloads"),
      markDownloaded,
      errorCode: (error) => error instanceof MobileApiError ? error.code ?? (error.status ? `http_${error.status}` : null) : null,
      log: (line) => this.addLog(line),
    });
    this.drop.on("changed", () => {
      if (this.drop) this.patch({ drop: this.drop.snapshot() });
    });
    this.drop.on("notify", (notice) => this.emit("notify", { ...notice, tab: "profile" }));
    // The stream does not clear the session itself; a regular request decides.
    this.liveEvents.on("unauthorized", () => void this.checkAccount(true));
    this.accessToken = await this.loadString("access_token");
    this.state.sessionAvailable = this.accessToken !== null;
    this.state.settings = await this.loadSettings();
    await this.loadUpdateNews();
    await this.loadSyncState();
    await this.notices.load();
    this.remoteStored = await this.remoteConfigStore.load();
    await this.protocolHistory.load();
    this.state.announcements = this.announcements();
    await this.telemetry.setEnabled(telemetryAllowed(this.state.settings)).catch((error: unknown) => {
      this.addLog(`Статистика подключений: ${messageOf(error)}`);
    });
    const recoveredKillSwitch = await this.killSwitch.recover();
    if (recoveredKillSwitch && !this.state.settings.killSwitch) {
      await this.killSwitch.disable();
    } else if (recoveredKillSwitch) {
      this.patch({ status: "error", statusDetail: this.uiText("Kill Switch сохраняет защиту после завершения приложения. Подключитесь или отключите VPN.", "Kill Switch is protecting traffic after the app closed. Connect or disconnect the VPN.") });
    }
    this.startKillSwitchHealthMonitor();
    this.profile = await this.loadProfile();
    if (this.profile) {
      this.state.servers = this.profile.servers;
      this.state.selectedSubscriptionId = this.profile.subscriptionId;
      this.state.selectedServerId = await this.loadString("selected_server")
        ?? this.bestServer(this.profile.servers)?.id
        ?? null;
    }
    this.applyLoginItemSettings();
    this.state.busy = false;
    this.emitChanged();
    void this.reconcileFavorites();
    // Before any tunnel: protocol advice describes the user's own operator.
    void this.refreshRemoteConfig();
    void this.endpointsStore.refresh().then(() => this.routingAssets.refresh());
    this.backgroundTimer = setInterval(() => void this.backgroundTick(), BACKGROUND_TICK_MS);
    this.homeTimer = setInterval(() => this.checkHomeSoon(), HOME_TICK_MS);
    this.maintenanceTimer = setInterval(() => void this.checkMaintenance(), MAINTENANCE_CHECK_MS);
    this.presenceKeepalive = setInterval(() => this.reportPresenceSoon(), PRESENCE_REFRESH_MS);
    this.startLiveEvents();
    const refreshStartupAccount = async (showBusy: boolean): Promise<void> => {
      if (!this.accessToken) return;
      try {
        await this.refreshAccount(showBusy);
      } catch (error) {
        this.addLog(`Синхронизация аккаунта: ${messageOf(error)}`);
      }
      this.refreshHomeRoadSoon();
    };
    const hasCachedProfile = this.hasReusableProfile();
    if (!hasCachedProfile) await refreshStartupAccount(true);
    if (this.profile && this.state.settings.autoConnectOnLaunch) {
      void this.connect("auto_connect").catch((error: unknown) => {
        this.addLog(`Автоподключение: ${messageOf(error)}`);
      }).finally(() => {
        if (hasCachedProfile) void refreshStartupAccount(false);
      });
    } else {
      if (hasCachedProfile) void refreshStartupAccount(false);
      if (this.profile) void this.pingServers();
    }
    void this.updater?.check(true);
    this.updater?.startPeriodicChecks();
  }

  private announceUpdate(version: string): void {
    if (this.announcedUpdateVersion === version) return;
    this.announcedUpdateVersion = version;
    this.emit("notify", {
      title: this.noticeCopy.update(version),
      body: releaseSummary(this.state.update.releaseNotes) || this.noticeCopy.updateDetail,
      tab: "home",
    });
  }

  snapshot(): AppSnapshot {
    const routes = this.xray.serviceRoutes;
    const connected = this.state.status === "connected" && this.xray.isRunning();
    const hotSwitchServerIds = connected ? (routes?.selectableMainIds ?? []).filter((id) => this.canManualHotSwitch(id)) : [];
    const hotSwitch = connected && routes?.mainSelectionCertain === false ? {
      phase: "uncertain" as const, targetServerId: this.state.hotSwitch?.targetServerId ?? this.state.selectedServerId ?? "",
      message: this.uiText("Не удалось подтвердить маршрут. Переподключитесь или повторите выбор.", "Could not confirm the route. Reconnect or try selecting it again."),
    } : connected ? this.state.hotSwitch ?? null : null;
    const snapshot = structuredClone({ ...this.state, hotSwitch, hotSwitchServerIds });
    if (hotSwitchServerIds.length && this.tunnelPings.hasResults) {
      this.tunnelPings.fill(snapshot.serverLatencies, hotSwitchServerIds, this.xray.serviceRoutes?.authentication, this.protocolHistory.networkKey());
    }
    for (const server of snapshot.servers) delete server.trustTunnel;
    return snapshot;
  }

  async beginLogin(): Promise<LoginChallenge> {
    if (this.guestConnection.active) throw new Error(this.uiText("Сначала завершите гостевой режим.", "End guest mode first."));
    if (this.state.busy) throw new Error(this.uiText("Дождитесь завершения текущей операции", "Wait for the current operation to finish."));
    let generation = this.loginGeneration;
    this.patch({ busy: true, statusDetail: null });
    try {
      const accountHint = await this.loadString("account_hint");
      const challenge = await this.api.createChallenge({
        accountActivationSupported: true,
        numberMatchSupported: true,
        ...(isAccountHint(accountHint) ? { accountHint } : {}),
        ...this.deviceRegistration(),
      });
      if (generation !== this.loginGeneration) throw new Error(this.uiText("Вход отменён", "Sign-in cancelled."));
      generation = ++this.loginGeneration;
      void this.pollLogin(challenge, generation);
      const verificationUri = challenge.activationUriComplete ?? challenge.verificationUriComplete;
      if (!verificationUri) throw new Error(this.uiText("Сервер не вернул ссылку авторизации", "The server did not return a sign-in link."));
      const telegramUri = challenge.telegramUriComplete;
      return {
        verificationUri,
        verificationCode: challenge.activationCode ?? challenge.verificationCode ?? null,
        expiresAt: challenge.expiresAt,
        matchNumber: matchNumber(challenge.matchNumber),
        telegramUri: typeof telegramUri === "string" && isTelegramLink(telegramUri) ? telegramUri : null,
        approvalRequested: challenge.approvalRequested === true,
      };
    } finally {
      if (generation === this.loginGeneration) this.patch({ busy: false });
    }
  }

  /** This computer's key and description, sent when it signs in. */
  private deviceRegistration() {
    return {
      publicKeySpki: this.identity.publicKeySpkiBase64Url(),
      deviceLabel: "Levik VPN for macOS",
      deviceModel: `${platform()} ${process.arch}`.slice(0, 128),
      deviceOs: `macOS ${release()}`.slice(0, 128),
      appVersion: app.getVersion(),
      requestSigningAlgorithm: "RS256",
      profileEncryptionAlgorithm: "RSA-OAEP+A256GCM",
    };
  }

  /** Signs in with the code a signed-in device shows next to its QR; a computer has no camera to scan it. */
  async signInWithPairingCode(code: string): Promise<void> {
    if (this.guestConnection.active) throw new Error(this.uiText("Завершите гостевой режим перед входом в аккаунт.", "End guest mode before signing in."));
    if (this.accessToken) throw new Error(this.uiText("Этот компьютер уже вошёл в аккаунт", "This computer is already signed in."));
    if (this.state.busy) throw new Error(this.uiText("Дождитесь завершения текущей операции", "Wait for the current operation to finish."));
    const pairingCode = normalizePairingCode(code);
    // A QR sign-in waiting on screen is replaced by this one.
    const generation = ++this.loginGeneration;
    this.patch({ busy: true, statusDetail: null, loginPending: false });
    try {
      const response = await this.api.claimDevicePairing({ pairingCode, ...this.deviceRegistration() });
      if (response.state !== "authenticated" || typeof response.accessToken !== "string") {
        throw new Error(this.uiText("Сервер не подтвердил вход", "The server did not confirm sign-in."));
      }
      if (generation !== this.loginGeneration) throw new Error(this.uiText("Вход отменён", "Sign-in cancelled."));
      await this.completeSignIn(response.accessToken, null, generation);
    } finally {
      if (generation === this.loginGeneration) this.patch({ busy: false });
    }
  }

  async createDevicePairing(): Promise<DevicePairing> {
    const response = await this.withSession((token) => this.api.devicePairings(token, { op: "create" }));
    return parseDevicePairing(response.pairing);
  }

  async devicePairingStatus(id: string): Promise<DevicePairingStatus> {
    const status = parseDevicePairingStatus(await this.withSession((token) => this.api.devicePairings(token, { op: "status", id })));
    if (status.state === "connected") this.refreshRemoteIfWatched();
    return status;
  }

  async cancelDevicePairing(id: string): Promise<void> {
    await this.withSession((token) => this.api.devicePairings(token, { op: "cancel", id }));
  }

  cancelLogin(): void {
    this.loginGeneration += 1;
    this.patch({ busy: false, statusDetail: null, loginPending: false });
  }

  async logout(): Promise<void> {
    this.loginGeneration += 1;
    this.homePolicy.stopped();
    await this.disconnect();
    const token = this.accessToken;
    if (token) {
      await this.withdrawPresence();
      try {
        await this.api.logout(token);
      } catch (error) {
        this.addLog(`Выход на сервере: ${messageOf(error)}`);
      }
    }
    await this.clearLocalSession(null);
  }

  private accessRequest = 0;
  private refreshOnReturn = false;
  private refreshIpOnReturn = false;

  async refreshAccount(showBusy = true): Promise<void> {
    if (this.guestConnection.active) return;
    const token = this.accessToken;
    if (!showBusy && this.state.busy) return;
    const request = ++this.accessRequest;
    const current = () => this.accessRequest === request && !this.guestConnection.active && this.accessToken === token;
    const canUseCache = this.hasReusableProfile();
    if (showBusy) this.patch({ busy: true, ...(!canUseCache ? { accessCheck: "loading" } : {}) });
    let loaded = false;
    try {
      const response = await this.withSession((token) => this.api.account(token));
      if (!current()) return;
      const account = mapAccount(response);
      const subscriptionId = preferredSubscription(account.subscriptions, this.state.selectedSubscriptionId);
      loaded = true;
      if (!showBusy && ["connecting", "reconnecting", "disconnecting"].includes(this.state.status)) {
        this.patch({ account });
        return;
      }
      const selected = account.subscriptions.find((item) => item.uuid === subscriptionId);
      const loadProfile = selected?.status.toLowerCase() === "active" && (!selected.expireAt || Date.parse(selected.expireAt) > Date.now());
      this.patch({ account, selectedSubscriptionId: subscriptionId, accessCheck: loadProfile && (!canUseCache ||
        subscriptionId !== this.state.selectedSubscriptionId) ? "loading" : "ready",
        ...(this.state.status === "disconnected" && this.state.accessCheck === "loading" ? { statusDetail: null } : {}) });
      this.lastAccountCheckAt = Date.now();
      void this.syncSettingsNow();
      void this.checkExpiry();
      if (subscriptionId && loadProfile) await this.loadTunnelProfile(subscriptionId, !showBusy);
      if (current()) this.patch({ accessCheck: "ready" });
    } catch (error) {
      if (current()) this.patch({ accessCheck: this.hasReusableProfile() ? "ready" : !loaded ? "accountError"
        : error instanceof MobileApiError && error.code === "device_limit_reached" ? "deviceLimit" : "profileError" });
      throw error;
    } finally {
      if (showBusy && request === this.accessRequest && !this.guestConnection.active
        && (this.accessToken === token || !this.accessToken)) this.patch({ busy: false });
    }
  }

  async selectSubscription(subscriptionId: string): Promise<void> {
    if (this.guestConnection.active) throw new Error(this.uiText("Сначала завершите гостевой режим.", "End guest mode first."));
    if (this.routeProbeAbort) this.cancelRouteProbes();
    if (!this.state.account?.subscriptions.some((item) => item.uuid === subscriptionId)) {
      throw new Error(this.uiText("Подписка не найдена", "Subscription not found."));
    }
    const reconnect = this.xray.isRunning();
    if (reconnect) await this.stopTunnelForReplacement();
    ++this.accessRequest;
    this.patch({ selectedSubscriptionId: subscriptionId, busy: true, accessCheck: "loading" });
    try {
      await this.loadTunnelProfile(subscriptionId);
      this.patch({ accessCheck: "ready" });
      if (reconnect) await this.connect();
    } catch (error) {
      this.patch({ accessCheck: this.hasReusableProfile() ? "ready" :
        error instanceof MobileApiError && error.code === "device_limit_reached" ? "deviceLimit" : "profileError" });
      if (reconnect) this.patch({ status: "error", statusDetail: messageOf(error), sessionStartedAt: null });
      throw error;
    } finally {
      this.patch({ busy: false });
    }
  }

  async selectServer(serverId: string): Promise<void> {
    if (this.guestConnection.active) throw new Error(this.uiText("Сначала завершите гостевой режим.", "End guest mode first."));
    const server = this.state.servers.find((item) => item.id === serverId);
    if (!server) throw new Error(this.uiText("Сервер не найден", "Server not found."));
    this.assertProtocolAllowed(server);
    if (this.routeProbeAbort) this.cancelRouteProbes();
    if (!this.climbingLadder) this.smartLadder.reset();
    const reconnect = this.xray.isRunning();
    const stop = reconnect ? this.stopTunnelForReplacement() : null;
    const intent = this.connectionIntent;
    if (stop) await stop;
    if (intent !== this.connectionIntent) return;
    try {
      this.state.selectedServerId = serverId;
      await this.persistManualServer(serverId);
      this.emitChanged();
      if (reconnect && intent === this.connectionIntent) await this.connect();
    } catch (error) {
      if (reconnect && intent === this.connectionIntent) this.patch({ status: "error", statusDetail: messageOf(error), sessionStartedAt: null });
      throw error;
    }
  }

  /** Keep the live core and confirmed exit until the requested route is ready. */
  async chooseServer(serverId: string): Promise<void> {
    await this.chooseManualServer(serverId, ++this.manualSelection);
  }

  async chooseCountry(countryCode: string): Promise<void> {
    const servers = countryServers(this.state.servers, countryCode);
    if (!servers.length) throw new Error(this.uiText("Страна не найдена", "Country not found."));
    const intent = ++this.manualSelection;
    this.xray.serviceRoutes?.cancelManualSelection?.();
    const selected = servers.find((server) => server.id === this.state.selectedServerId && !this.isProtocolDisabled(server));
    if (!selected && servers.some((server) => this.state.serverLatencies[server.id] === undefined)) await this.pingServers();
    const best = selected ?? this.bestServer(countryServers(this.state.servers, countryCode));
    if (best && intent === this.manualSelection) await this.chooseManualServer(best.id, intent);
  }

  private async chooseManualServer(serverId: string, intent: number): Promise<void> {
    if (this.guestConnection.active) throw new Error(this.uiText("Сначала завершите гостевой режим.", "End guest mode first."));
    const server = this.state.servers.find((candidate) => candidate.id === serverId);
    if (!server) throw new Error(this.uiText("Сервер не найден", "Server not found."));
    this.assertProtocolAllowed(server);
    this.xray.serviceRoutes?.cancelManualSelection?.();
    if (this.state.settings.automaticServer) await this.updateSettings({ automaticServer: false });
    if (intent !== this.manualSelection || this.state.settings.automaticServer) return;
    const routes = this.xray.serviceRoutes;
    const config = this.lastConfig;
    const connected = this.state.status === "connected" && this.xray.isRunning();
    if (serverId === this.state.selectedServerId && (!connected || routes?.mainServerId === serverId)
      && routes?.mainSelectionCertain !== false) { this.patch({ hotSwitch: null }); return; }
    if (!connected || !routes || !this.canManualHotSwitch(serverId)) {
      this.patch({ hotSwitch: null });
      await this.selectServer(serverId);
      return;
    }
    const connection = this.connectionIntent;
    if (!this.climbingLadder) this.smartLadder.reset();
    const preparing = this.uiText(`Проверяем ${server.name}. Текущее подключение продолжает работать.`,
      `Checking ${server.name}. Your current connection stays active.`);
    this.patch({ hotSwitch: { phase: "preparing", targetServerId: serverId, message: preparing } });
    const result = await selectMain(routes, serverId);
    if (intent !== this.manualSelection || connection !== this.connectionIntent || this.lastConfig !== config
      || this.state.status !== "connected" || !this.xray.isRunning()) return;
    if (result.status === "applied") {
      rememberAutomaticMain(config, result.serverId, false);
      this.state.selectedServerId = result.serverId;
      void this.pingInstalledRoutes();
      const applied = this.uiText(`Новые соединения — через ${server.name}. Ранее открытые могут сохранять прежний выход.`,
        `New connections use ${server.name}. Existing connections may keep their previous exit.`);
      this.patch({ statusDetail: this.serviceConnectionDetail(server),
        hotSwitch: { phase: "applied", targetServerId: result.serverId, message: applied } });
      await this.persistManualServer(result.serverId).catch(() => {
        if (intent !== this.manualSelection) return;
        this.patch({ hotSwitch: { phase: "applied", targetServerId: result.serverId, message: this.uiText(
          "Маршрут переключён, но сохранить выбор не удалось.",
          "The route changed, but the selection could not be saved.") } });
      });
      return;
    }
    if (result.status === "cancelled") { this.patch({ hotSwitch: null }); return; }
    const current = this.activeMainServer() ?? this.selectedServer();
    const uncertain = result.status === "uncertain" || routes.mainSelectionCertain === false;
    const message = uncertain
      ? this.uiText("Не удалось подтвердить маршрут. Переподключитесь или повторите выбор.", "Could not confirm the route. Reconnect or try selecting it again.")
      : this.uiText("Не удалось сменить сервер. Предыдущее подключение сохранено.", "Could not switch servers. Your previous connection is still active.");
    this.patch({ statusDetail: uncertain ? message : current ? this.serviceConnectionDetail(current) : null,
      hotSwitch: { phase: uncertain ? "uncertain" : "failed", targetServerId: serverId, message } });
    throw new Error(message);
  }

  private canManualHotSwitch(serverId: string): boolean {
    const server = this.state.servers.find((item) => item.id === serverId);
    if (!server || !this.lastConfig || isHomeRoadServer(server.name) || this.systemAsleep) return false;
    return canManualHotSwitch(server, this.profile?.servers.find((item) => item.id === serverId),
      this.installedMainSources.get(this.lastConfig), this.xray.serviceRoutes);
  }

  private persistManualServer(serverId: string): Promise<void> {
    const write = this.manualServerWrite.catch(() => {}).then(async () => {
      if (this.state.selectedServerId === serverId) await this.secureStore.put("selected_server", Buffer.from(serverId));
    });
    this.manualServerWrite = write;
    return write;
  }

  private uiText(ru: string, en: string): string {
    return this.uiLocale() === "en" ? en : ru;
  }

  /**
   * «Автоматически» in the server list, docs/app-platform.md "Smart Auto":
   * Smart Auto picks the server now and on every connection.
   */
  async selectAutomatic(): Promise<void> {
    this.manualSelection++;
    this.patch({ hotSwitch: null });
    if (!this.state.settings.automaticServer) await this.updateSettings({ automaticServer: true });
    if (this.xray.isRunning() && this.xray.serviceRoutes?.automaticAvailable) {
      await this.refreshLiveLoad(15_000);
      await this.xray.serviceRoutes.refreshAutomatic();
      return;
    }
    await Promise.all([this.refreshLiveLoad(), this.pingServers()]);
    const best = this.bestServer(this.state.servers, !this.xray.isRunning());
    if (best && best.id !== this.state.selectedServerId) await this.selectServer(best.id);
  }

  /**
   * The best server of a country, docs/app-platform.md "Server list". A server
   * of the country that is already selected stays.
   */
  async selectCountry(countryCode: string): Promise<void> {
    const servers = countryServers(this.state.servers, countryCode);
    if (!servers.length) throw new Error(this.uiText("Страна не найдена", "Country not found."));
    if (servers.some((server) => server.id === this.state.selectedServerId)) return;
    if (servers.some((server) => this.state.serverLatencies[server.id] === undefined)) await this.pingServers();
    const best = this.bestServer(countryServers(this.state.servers, countryCode));
    if (best) await this.selectServer(best.id);
  }

  async connectGuest(raw: string): Promise<void> {
    if (this.state.busy || this.xray.isRunning() || this.killSwitch.isActive()
      || !["disconnected", "error"].includes(this.state.status)) {
      throw new Error("Сначала отключите текущее VPN-подключение, затем подключитесь через телефон.");
    }
    const invitation = parseGuestInvitation(raw);
    guestInterface(invitation.host);
    this.clearPause();
    this.cancelLogin();
    this.cancelRouteProbes();
    this.connectionIntent += 1;
    this.lastConfig = null;
    this.lastTrustTunnel = undefined;
    this.lastTuic = undefined;
    this.lastWorkingServerId = null;
    this.trafficCheck = null;
    this.resetTrafficStats();
    await this.guestConnection.connect(invitation);
  }

  async disconnectGuest(restoreServices = true): Promise<void> {
    if (!this.guestConnection.active) return;
    await this.guestConnection.disconnect();
    this.lastConfig = null;
    this.lastTrustTunnel = undefined;
    this.lastTuic = undefined;
    this.lastWorkingServerId = null;
    this.resetTrafficStats();
    if (restoreServices && this.accessToken) this.refreshHomeRoadSoon();
  }

  private hasReusableProfile(): boolean {
    const profile = this.profile;
    return profile !== null && profile.subscriptionId === this.state.selectedSubscriptionId
      && (!profile.subscriptionExpiresAt || Date.parse(profile.subscriptionExpiresAt) > Date.now());
  }

  async connect(trigger: SessionTrigger = "user"): Promise<void> {
    if (this.state.pauseUntil || this.pauseDisconnect) {
      if (trigger !== "user") return;
      const disconnecting = this.pauseDisconnect;
      this.clearPause();
      await disconnecting;
    }
    if (this.guestConnection.active) { if (trigger === "user") await this.guestConnection.retry(); return; }
    if (this.xray.isRunning() || this.state.status === "connecting") return;
    const intent = ++this.connectionIntent;
    // Connecting by hand at home: the VPN stays on until the next arrival.
    if (trigger === "user" && this.homePolicy.asleep) this.homePolicy.resumedByUser();
    const cached = this.hasReusableProfile();
    // Profile refresh can invalidate the session. Keep it outside the serialized core lifecycle.
    if (!cached) {
      const subscriptionId = this.state.selectedSubscriptionId;
      if (!subscriptionId) throw new Error(this.uiText("Выберите активную подписку", "Choose an active subscription."));
      await this.loadTunnelProfile(subscriptionId);
      if (intent !== this.connectionIntent || this.guestConnection.active) return;
      if (!this.hasReusableProfile()) throw new Error(this.uiText("Нет действующего профиля VPN", "There is no valid VPN profile."));
    }
    if (!this.state.settings.automaticServer && this.state.selectedServerId === EXTERNAL_AUTO_ID && !await this.selectExternalRoute()) return;
    const newAutomaticSession = this.state.settings.automaticServer && !this.telemetry.active;
    const stalePings = !hasMeasuredLatency(this.state.serverLatencies) || Date.now() - this.latenciesMeasuredAt > LATENCY_FRESH_MS;
    // Warm connections use existing measurements; a running core can recheck its routes itself.
    if (!cached && this.state.settings.automaticServer && (newAutomaticSession || stalePings)) {
      await Promise.all([
        newAutomaticSession ? this.refreshLiveLoad(15_000) : Promise.resolve(),
        stalePings ? this.pingServers() : Promise.resolve(),
      ]);
    }
    if (intent !== this.connectionIntent) return;
    const selected = this.selectedServer();
    if (newAutomaticSession || this.state.settings.automaticServer && selected && this.isProtocolDisabled(selected)) {
      if (newAutomaticSession && !cached && !await this.refreshRouteMeasurements()) return;
      await this.followBestServer(this.state.servers, newAutomaticSession);
    }
    if (intent !== this.connectionIntent) return;
    let server = this.selectedServer();
    if (!server || !this.profile) throw new Error(this.uiText("Выберите VPN-сервер", "Choose a VPN server."));
    if (!this.telemetry.active) {
      // Start these before the helper changes the default route without waiting for replies.
      void this.telemetry.prepareNetwork();
      void defaultRouteNetworkType().then((network) => {
        if (network && intent === this.connectionIntent) this.telemetry.record((session) => session.setNetwork(network));
      }).catch(() => {});
      this.telemetry.begin(trigger, sessionSettings(this.state.settings));
      this.nextAttemptCause = "initial";
    }
    const failed = new Set<string>();
    for (;;) {
      this.resetTrafficStats();
      this.patch({ status: "connecting", statusDetail: this.uiText(`Подключение через ${server.name}…`, `Connecting through ${server.name}…`), busy: true, downloadBytes: 0, uploadBytes: 0 });
      const progress = this.recordAttempt(server, this.nextAttemptCause);
      this.nextAttemptCause = "reconnect";
      try {
        if (this.state.settings.killSwitch) this.killSwitch.prepareForTunnelStart();
        if (this.state.settings.preventDnsLeaks) await this.dnsLeakProtection.enable();
        progress.reach("profile", "config_invalid");
        const config = this.buildAllowedTunnelConfig(this.serviceProfileFor(server), server);
        this.lastConfig = config;
        this.lastTuic = server.tuic;
        this.lastTrustTunnel = server.trustTunnel;
        // The helper verifies traffic through the tunnel before it reports success.
        progress.reach("core", "core_start_failed");
        await this.startXray(config);
        this.lockdownActive = false;
        this.reconnectAttempts = 0;
        this.patch({
          status: "connected",
          statusDetail: this.serviceConnectionDetail(server),
          sessionStartedAt: Date.now(),
        });
        this.recordConnected();
        return;
      } catch (error) {
        await this.dnsLeakProtection.disable().catch((cleanupError: unknown) => this.addLog(`DNS-защита: ${messageOf(cleanupError)}`));
        progress.fail(error);
        failed.add(server.id);
        const next = await this.automaticConnectFallback(server, error, failed);
        if (next) {
          this.addLog(`Smart Auto: ${server.name} не подключился (${messageOf(error)}); пробуем ${next.name}`);
          server = next;
          this.nextAttemptCause = "failover";
          continue;
        }
        this.patch({ status: "error", statusDetail: messageOf(error), sessionStartedAt: null });
        void this.telemetry.finish("error", progress.code);
        throw error;
      } finally {
        this.patch({ busy: false });
      }
    }
  }

  /**
   * An automatic connection whose server does not carry traffic tries the next
   * best one, a few at most, instead of stopping at an error the user can only
   * answer by picking a server. The failure counts against the server's
   * protocol on this network, so the next connection does not start there.
   * Failures of the computer's own network or of the app are not the server's.
   */
  private async automaticConnectFallback(server: TunnelServer, error: unknown, failed: ReadonlySet<string>): Promise<TunnelServer | null> {
    if (!this.state.settings.automaticServer || this.systemAsleep || failed.size >= MAX_AUTOMATIC_CONNECT_SERVERS) return null;
    const failure = error instanceof Error ? helperStartFailure(error.message) : null;
    if (!failure || !["verify", "handshake"].includes(failure[0]) || failure[1] === "unreachable") return null;
    const network = this.protocolHistory.networkKey();
    if (network) {
      const node = nodeIdForServer(server) ?? server.id;
      await this.protocolHistory.update((history) => recordFailure(history, network, protocolOf(server), node, Date.now(), server.id));
    }
    const next = this.bestServer(this.state.servers.filter((item) => !failed.has(item.id)));
    if (!next) return null;
    this.state.selectedServerId = next.id;
    await this.secureStore.put("selected_server", Buffer.from(next.id));
    this.emitChanged();
    return next;
  }

  async pauseVpn(minutes: 15 | 60): Promise<void> {
    if (this.guestConnection.active || this.state.status !== "connected" || this.state.pauseUntil) {
      throw new Error(this.uiText("Пауза доступна для активного VPN-подключения.", "Connect the VPN before pausing it."));
    }
    const until = Date.now() + minutes * 60_000;
    this.patch({ pauseUntil: until });
    this.cancelRouteProbes();
    this.smartLadder.reset();
    const disconnecting = this.stopConnection("user", "pause");
    this.pauseDisconnect = disconnecting;
    try {
      await disconnecting;
    } catch (error) {
      if (this.state.pauseUntil === until) this.clearPause();
      throw error;
    } finally {
      if (this.pauseDisconnect === disconnecting) this.pauseDisconnect = null;
    }
    if (this.state.pauseUntil !== until) return;
    this.pauseTimer = setTimeout(() => {
      if (this.state.pauseUntil !== until) return;
      this.clearPause();
      void this.connect("auto_connect").catch((error: unknown) => {
        const message = messageOf(error);
        this.addLog(`Подключение после паузы: ${message}`);
        if (this.state.status === "disconnected") this.patch({ status: "error", statusDetail: message });
      });
    }, Math.max(0, until - Date.now()));
    this.pauseTimer.unref();
  }

  private clearPause(): void {
    if (this.pauseTimer) clearTimeout(this.pauseTimer);
    this.pauseTimer = null;
    if (this.state.pauseUntil) this.patch({ pauseUntil: null });
  }

  disconnect(): Promise<void> {
    this.cancelDiagnosis();
    if (this.repairTarget) this.xray.serviceRoutes?.cancelManualSelection?.();
    this.clearPause();
    if (this.guestConnection.active) return this.disconnectGuest();
    this.cancelRouteProbes();
    this.smartLadder.reset();
    return this.stopConnection("user", "user");
  }

  private stopConnection(by: EndBy, code: string | null): Promise<void> {
    if (this.guestConnection.active) {
      return by === "user" || by === "system" && code !== "home" ? this.disconnectGuest(by === "user") : Promise.resolve();
    }
    const pending = this.normalStopTail.then(() => this.stopNormalConnection(by, code));
    this.normalStopTail = pending.catch(() => {});
    return pending;
  }

  private async stopNormalConnection(by: EndBy, code: string | null): Promise<void> {
    this.cancelRouteProbes();
    this.lastWorkingServerId = null;
    void this.telemetry.finish(by, code);
    if (!this.xray.isRunning()) {
      await Promise.all([
        this.dnsLeakProtection.disable(),
        this.killSwitch.disable(),
      ]);
      this.patch({ status: "disconnected", statusDetail: null, sessionStartedAt: null });
      return;
    }
    this.patch({ status: "disconnecting", statusDetail: this.uiText("Отключение…", "Disconnecting…") });
    try {
      await this.xray.stop();
    } finally {
      await Promise.all([
        this.dnsLeakProtection.disable(),
        this.killSwitch.disable(),
      ]);
    }
    this.lockdownActive = false;
    this.lastConfig = null;
    this.lastTrustTunnel = undefined;
    this.lastTuic = undefined;
    this.patch({ status: "disconnected", statusDetail: null, sessionStartedAt: null });
  }

  /** Settings changed here ("user") or by another device of the account ("sync"). */
  async updateSettings(patch: Partial<AppSettings>, origin: "user" | "sync" = "user"): Promise<void> {
    if (this.guestConnection.active) { if (origin === "sync") return; throw new Error(this.uiText("Настройки обычного VPN доступны после завершения гостевого режима.", "End guest mode to change your VPN settings.")); }
    this.invalidateRouteMeasurements();
    const previous = this.state.settings;
    const next = validateSettings({ ...previous, ...patch });
    if (next.updateChannel !== previous.updateChannel && this.updater && !this.updater.canChangeChannel()) {
      throw new Error(this.uiText("Дождитесь завершения обновления.", "Wait for the current update to finish."));
    }
    const reconnect = this.xray.isRunning() && affectsTunnel(previous, next);
    this.state.settings = next;
    if (previous.language !== next.language && this.state.status === "connected" && !this.state.hotSwitch) {
      this.state.statusDetail = this.serviceConnectionDetail(this.selectedServer());
    }
    if (previous.automaticServer !== next.automaticServer) {
      await this.xray.serviceRoutes?.setAutomaticEnabled?.(next.automaticServer);
      const installed = this.xray.serviceRoutes?.mainServerId;
      if (installed) rememberAutomaticMain(this.lastConfig, installed, next.automaticServer);
    }
    await this.secureStore.put("settings", Buffer.from(JSON.stringify(serializeSettings(next))));
    if (next.updateChannel !== previous.updateChannel) void this.updater?.checkNewChannel();
    if (next.autoInstallUpdates && !previous.autoInstallUpdates && next.updateChannel === previous.updateChannel) this.preloadUpdate();
    this.applyLoginItemSettings();
    this.emitChanged();
    if (origin === "user") await this.recordSyncedChanges(previous, next);
    if (previous.favoriteNodes !== next.favoriteNodes || previous.favoriteServerIds.join("\0") !== next.favoriteServerIds.join("\0")) {
      await this.reconcileFavorites();
    }
    if (previous.sharePresence !== next.sharePresence) this.reportPresenceSoon(true);
    if (telemetryAllowed(previous) !== telemetryAllowed(next)) await this.telemetry.setEnabled(telemetryAllowed(next));
    this.telemetry.record((session) => session.updateSettings(sessionSettings(next)));
    if (!previous.automaticServer && next.automaticServer) void this.pingServers();
    if (this.guestConnection.active) return;
    if (previous.killSwitch && !next.killSwitch) await this.killSwitch.disable();
    if (!previous.killSwitch && next.killSwitch && reconnect) {
      await this.killSwitch.enable();
      await this.killSwitch.allowTunnel();
    }
    if (previous.preventDnsLeaks && !next.preventDnsLeaks) await this.dnsLeakProtection.disable();
    if (reconnect) {
      await this.stopTunnelForReplacement();
      await this.connect();
    }
  }

  async shutdown(reason: "quit" | "app_update" = "quit"): Promise<void> {
    this.clearPause();
    await this.pauseDisconnect?.catch(() => {});
    if (this.guestConnection.active) await this.disconnectGuest(false);
    this.cancelRouteProbes();
    if (this.serviceRoutesRetry) clearTimeout(this.serviceRoutesRetry);
    this.serviceRoutesRetry = null;
    this.loginGeneration += 1;
    const saved = this.telemetry.finish("system", reason === "app_update" ? "app_update" : null);
    this.stopKillSwitchHealthMonitor();
    if (this.backgroundTimer) clearInterval(this.backgroundTimer);
    this.backgroundTimer = null;
    if (this.homeTimer) clearInterval(this.homeTimer);
    this.homeTimer = null;
    if (this.maintenanceTimer) clearInterval(this.maintenanceTimer);
    this.maintenanceTimer = null;
    this.stopPresence();
    this.liveEvents?.stop();
    await Promise.race([Promise.all([this.withdrawPresence(), this.drop?.stop()]), delay(2_000)]);
    // Unsent setting changes are kept on disk and sent after the next start.
    if (this.settingsPushTimer) clearTimeout(this.settingsPushTimer);
    this.settingsPushTimer = null;
    try {
      await Promise.all([this.xray.stop(), this.homeRoad.stop()]);
    } finally {
      await Promise.all([
        this.dnsLeakProtection.disable(),
        this.killSwitch.disable(),
      ]);
      await macHelper.shutdown();
      await saved;
      this.telemetry.dispose();
      await this.trafficHistory.flush().catch(() => {});
    await this.diskLog?.flush();
    }
  }

  async pingServers(catalog = false): Promise<void> {
    // Inside the TUN a TCP connect can finish locally even when the server is down.
    if (this.tunnelCapturesPings()) {
      await Promise.all([this.refreshLiveLoad(), catalog && this.pingInstalledRoutes(true)]);
      return;
    }
    if (this.pingPromise) return this.pingPromise;
    const servers = this.state.servers;
    const profile = this.profile;
    const network = this.protocolHistory.networkKey();
    const active = () => this.profile === profile && this.state.servers === servers && !this.tunnelCapturesPings();
    const pending = (async () => {
      const disabled = this.disabledProtocols();
      const allowed = servers.filter((server) => !disabled.has(protocolOf(server)));
      const selected = this.state.selectedServerId;
      allowed.sort((a, b) => Number(b.id === selected) - Number(a.id === selected));
      const [latencies] = await Promise.all([measureServerLatencies(allowed, active, (id, value) => {
        if (!active() || network !== this.protocolHistory.networkKey()) return;
        const sameNetwork = network === this.endpointNetwork;
        if (!sameNetwork) this.endpointLatencies = {};
        this.endpointNetwork = network;
        this.endpointLatencies[id] = value;
        const server = servers.find((item) => item.id === id);
        const route = server && this.measuredRoute(server, Date.now());
        const ms = route?.medianMs != null ? Math.round(route.medianMs) : value;
        this.patch({ serverLatencies: { ...(sameNetwork ? this.state.serverLatencies : {}), [id]: ms } });
      }), this.refreshLiveLoad()]);
      if (!active() || network !== this.protocolHistory.networkKey()) return;
      this.endpointNetwork = network;
      this.endpointLatencies = latencies;
      this.latenciesMeasuredAt = Date.now();
      this.patch({ serverLatencies: this.displayedRouteLatencies(latencies) });
      await this.followBestServer(servers);
    })();
    this.pingPromise = pending;
    try { await pending; }
    finally { if (this.pingPromise === pending) this.pingPromise = null; }
  }

  private async pingInstalledRoutes(catalog = false): Promise<void> {
    const config = this.lastConfig;
    const routes = this.xray.serviceRoutes;
    const auth = routes?.authentication;
    const candidates = config && compiledServiceRoutes(config)?.automatic?.candidates;
    if (!auth || !candidates || this.guestConnection.active || this.state.status !== "connected") return;
    const selected = routes.mainServerId ?? this.state.selectedServerId;
    const network = this.protocolHistory.networkKey();
    await this.tunnelPings.refresh({
      auth, network, candidates: catalog ? candidates : candidates.filter(({ id }) => id === selected),
      eligible: (id) => this.lastConfig === config && this.xray.isRunning() && this.state.status === "connected"
        && routes.authentication === auth && network === this.protocolHistory.networkKey()
        && this.state.serverLatencies[id] == null && this.canManualHotSwitch(id),
      changed: () => this.emitChanged(),
    });
  }

  private tunnelCapturesPings(): boolean {
    return this.xray.isRunning() || this.state.status === "connecting";
  }

  async revokeDevice(subscriptionId: string, deviceId: string): Promise<void> {
    const subscription = this.state.account?.subscriptions.find((item) => item.uuid === subscriptionId);
    if (!subscription || !subscription.devices.items.some((item) => item.id === deviceId)) throw new Error(this.uiText("Устройство не найдено", "Device not found."));
    if (!subscription.actions.revokeDevice) throw new Error(this.uiText("Отзыв устройства недоступен для этой подписки", "This subscription does not allow removing devices."));
    if (deviceId === this.identity.deviceId()) throw new Error(this.uiText("Нельзя отвязать текущее устройство", "You cannot unlink the current device."));
    await this.withSession((token) => this.api.revokeDevice(token, subscriptionId, deviceId));
    await this.refreshAccount();
  }

  async personalPaymentMethods() {
    if (!this.state.account?.subscriptions.some(item => item.personalIp)) return [];
    return personalMethods(await this.withSession(token => this.api.paymentCatalog(token)));
  }

  private personalPaymentPending = false;

  async personalPayment(input: unknown): Promise<string> {
    const order = personalOrder(input, this.state.account?.subscriptions ?? []);
    if (!order || this.personalPaymentPending) throw new Error(this.uiText("Обновите данные подписки", "Refresh the subscription"));
    this.personalPaymentPending = true;
    try {
      const result = await this.withSession(token => this.api.createPersonalOrder(token, order));
      const link = personalCheckout(result, order);
      if (!link || !personalOrder(order, this.state.account?.subscriptions ?? [])) {
        throw new Error(this.uiText("Проверьте заказ в личном кабинете", "Check the order in your account"));
      }
      this.refreshIpOnReturn = true;
      return link;
    } finally {
      this.personalPaymentPending = false;
    }
  }

  async setSubscriptionShield(subscriptionId: string, enabled: boolean): Promise<void> {
    const subscription = this.state.account?.subscriptions.find((item) => item.uuid === subscriptionId);
    if (!subscription?.shield.supported) throw new Error(this.uiText("Levik Shield недоступен для этой подписки", "Levik Shield is unavailable for this subscription."));
    await this.withSession((token) => this.api.setSubscriptionShield(token, subscriptionId, enabled));
    await this.refreshAccount();
  }

  async authorizeActivation(code: string): Promise<void> {
    const normalized = normalizeActivationCode(code);
    await this.withSession((token) => this.api.authorizeActivation(token, normalized));
  }

  /** Remote requests get only a fixed summary. Only the local dialog can opt into details. */
  async createSupportReport(includeLog = false): Promise<string> {
    const now = new Date();
    const diagnosis = this.lastDiagnosis && now.getTime() - this.lastDiagnosis.at < DIAGNOSIS_REPORT_MS ? this.lastDiagnosis.summary : null;
    if (!includeLog) {
      // Free-form diagnostic text can contain a network name or provider-supplied address.
      const verdict = diagnosis && /^[A-Z_]{1,64}$/.test(diagnosis.verdict) ? diagnosis.verdict : null;
      return createSupportNote(["Levik VPN · " + process.platform + " " + this.state.appVersion,
        this.state.status, ...(verdict ? [verdict] : [])].join("\n"));
    }
    const log = (await this.diskLog?.read(MAX_SUPPORT_NOTE_BYTES)) ?? "";
    const report = supportReportText(this.state, { system: `macOS ${macosVersion()} (${process.arch})`, now, diagnosis });
    return createSupportNote(supportNoteText(report, log));
  }

  /** "It's not the VPN": one sentence for the support dialog, docs/app-platform.md "Diagnosis". */
  diagnose(site?: SiteRequest): Promise<DiagnosisSummary> {
    if (this.diagnosisPromise) throw new Error(this.uiText("Проверка уже идёт", "A check is already running"));
    const generation = ++this.diagnosisGeneration;
    this.repairAllowed = null;
    this.lastDiagnosis = null;
    this.diagnosisPromise = this.runDiagnosis(site).then((summary) => {
      if (generation !== this.diagnosisGeneration) return repairResult("cancelled", this.uiLocale());
      this.lastDiagnosis = { at: Date.now(), summary };
      return summary;
    }).finally(() => { this.diagnosisPromise = null; });
    return this.diagnosisPromise;
  }

  cancelDiagnosis(): void {
    this.diagnosisGeneration++;
    this.repairAllowed = null;
  }

  async applyDiagnosisAction(action: DiagnosisAction): Promise<DiagnosisSummary | void> {
    switch (action) {
      case "connect":
        await this.connect("user");
        return;
      case "bestServer": {
        if (this.diagnosisPromise || !this.repairAllowed?.() || this.lastDiagnosis?.summary.action !== "bestServer"
          || Date.now() - this.lastDiagnosis.at >= DIAGNOSIS_REPORT_MS) return repairResult("cancelled", this.uiLocale());
        const generation = ++this.diagnosisGeneration;
        this.diagnosisPromise = this.tryRepair(generation).finally(() => { this.diagnosisPromise = null; });
        const summary = await this.diagnosisPromise;
        if (generation === this.diagnosisGeneration) this.lastDiagnosis = { at: Date.now(), summary };
        return summary;
      }
      case "servers":
        this.emit("navigate", "servers");
        return;
      default:
        // Retrying and the report run in the window; the system settings open from ipc.ts.
        return;
    }
  }

  async dismissAnnouncement(id: string): Promise<void> {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error(this.uiText("Сообщение не найдено", "Announcement not found."));
    await this.notices.dismiss(id);
    this.patch({ announcements: this.announcements() });
  }

  /** A signed-in link to the website; the plain page when the app cannot sign in. */
  async cabinetUrl(target: CabinetTarget): Promise<string> {
    if (target === "/dashboard" || target === "/dashboard/plans" || target === "/dashboard/subscriptions" || target === "/dashboard/devices") {
      this.refreshOnReturn = accessView(this.state) !== null;
    }
    if (!this.accessToken) return cabinetFallbackUrl(target);
    try {
      const response = await this.withSession((token) => this.api.webHandoff(token, target));
      if (isHandoffUrl(response.url)) return response.url;
      this.addLog("Личный кабинет: сервер вернул некорректную ссылку");
    } catch (error) {
      this.addLog(`Личный кабинет: ${messageOf(error)}`);
    }
    return cabinetFallbackUrl(target);
  }

  returnedFromCabinet(): void {
    if (this.refreshIpOnReturn && !this.state.busy) {
      this.refreshIpOnReturn = false;
      this.handleDeepLink("profile");
    } else if (this.refreshOnReturn && !this.state.busy) this.handleDeepLink("home");
  }

  /** levik://open from the website, usually after a payment. */
  handleDeepLink(tab: AppTab): void {
    this.refreshOnReturn = false;
    this.refreshIpOnReturn = false;
    this.emit("navigate", accessView(this.state) ? "home" : tab);
    const now = Date.now();
    if (!this.accessToken || this.state.busy || now - this.lastLinkRefreshAt < LINK_REFRESH_INTERVAL_MS) return;
    this.lastLinkRefreshAt = now;
    void this.refreshAccount().catch((error: unknown) => this.addLog(`Обновление аккаунта: ${messageOf(error)}`));
  }

  checkForUpdates(): Promise<void> {
    if (!this.updater) throw new Error(this.uiText("Модуль обновлений недоступен", "The app updater is unavailable."));
    return this.updater.check(false);
  }

  downloadUpdate(): Promise<void> {
    if (!this.updater) throw new Error(this.uiText("Модуль обновлений недоступен", "The app updater is unavailable."));
    return this.updater.download();
  }

  private preloadUpdate(): void {
    if (this.updater?.snapshot().status !== "available") return;
    void this.updater.download().catch(() => {});
  }

  hasUpdateReadyOnQuit(): boolean {
    return this.state.settings.autoInstallUpdates === true && this.updater?.snapshot().status === "downloaded";
  }

  private async loadUpdateNews(): Promise<void> {
    try {
      const raw = await this.loadString("update_news");
      if (!raw) return;
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== "object" || !("version" in value) || value.version !== app.getVersion()) return;
      const title = "title" in value && typeof value.title === "string" ? value.title.trim().slice(0, 256) || null : null;
      const notes = releaseNotesText("notes" in value ? value.notes : null, value.version) ?? await bundledReleaseNotes();
      if (notes) this.state.updateNews = { version: value.version, title, notes };
      await this.secureStore.remove("update_news");
    } catch {
      // The app can still start when an old notification cannot be read.
    }
  }

  async installUpdate(): Promise<void> {
    if (!this.updater) throw new Error(this.uiText("Модуль обновлений недоступен", "The app updater is unavailable."));
    const update = this.updater.snapshot();
    if (update.status === "downloaded" && update.version) {
      const news = { version: update.version, title: update.releaseTitle ?? null, notes: update.releaseNotes ?? null };
      await this.secureStore.put("update_news", Buffer.from(JSON.stringify(news))).catch(() => {});
    }
    await this.updater.install(
      () => this.shutdown("app_update"),
      () => this.emit("updateInstalling"),
    );
  }

  async restoreAfterSystemResume(): Promise<void> {
    if (this.state.pauseUntil || this.pauseDisconnect) return;
    if (this.guestConnection.active) { await this.guestConnection.probe(); return; }
    if (this.resumePromise) return this.resumePromise;
    if (this.state.status === "error") return this.reconnectAfterWake();
    if (!this.lastConfig || !["connected", "reconnecting"].includes(this.state.status)) return;
    let progress: AttemptProgress | null = null;
    this.resumePromise = (async () => {
      await delay(1_500);
      let codes = ["other"];
      const healthy = await this.xray.isHealthy((failures) => { codes = failures; });
      this.telemetry.record((session) => {
        if (healthy) session.probeSucceeded();
        else session.probeFailed(codes);
      });
      if (healthy) return;
      if (this.xray.serviceRoutes?.smartAutoActive && this.xray.isRunning()) {
        this.patch({ statusDetail: this.uiText("Smart Auto временно недоступен. Текущее подключение сохранено.", "Smart Auto is temporarily unavailable. Your current connection stays active.") });
        void this.xray.serviceRoutes.refreshAutomatic();
        return;
      }
      const config = this.lastConfig;
      if (!config || !["connected", "reconnecting"].includes(this.state.status)) return;
      this.patch({ status: "reconnecting", statusDetail: this.uiText("Восстановление после сна или разблокировки…", "Restoring the connection after wake or unlock…") });
      progress = this.recordRecoveryAttempt("resume");
      if (this.state.settings.preventDnsLeaks) await this.dnsLeakProtection.enable();
      progress?.reach("core", "core_start_failed");
      await this.startXray(config);
      this.lockdownActive = false;
      this.reconnectAttempts = 0;
      this.patch({ status: "connected", statusDetail: this.uiText("Защищённое соединение восстановлено", "Secure connection restored.") });
      this.recordConnected();
    })().catch((error: unknown) => {
      progress?.fail(error);
      this.addLog(`Восстановление после сна: ${messageOf(error)}`);
      this.handleXrayExit(null, false);
    }).finally(() => { this.resumePromise = null; });
    return this.resumePromise;
  }

  /**
   * A connection that was working and failed without the user, for example
   * while the Mac slept, comes back on wake through the server that last
   * carried it. A connection the user never got working stays as it is.
   */
  private reconnectAfterWake(): Promise<void> {
    const serverId = this.lastWorkingServerId;
    if (!serverId || !this.state.settings.autoReconnect || !this.accessToken || this.state.busy) return Promise.resolve();
    this.resumePromise = (async () => {
      await delay(1_500);
      if (this.state.status !== "error" || this.xray.isRunning() || this.lastWorkingServerId !== serverId) return;
      if (!this.state.servers.some((item) => item.id === serverId)) return;
      this.addLog("Восстановление после сна: повторное подключение");
      if (this.state.selectedServerId !== serverId) await this.selectServer(serverId);
      await this.connect("resume");
    })().catch((error: unknown) => {
      this.addLog(`Восстановление после сна: ${messageOf(error)}`);
    }).finally(() => { this.resumePromise = null; });
    return this.resumePromise;
  }

  /** Sleep explains drops that are not the server's fault. */
  recordPowerEvent(state: Extract<PowerState, "suspend" | "resume">): void {
    this.invalidateRouteMeasurements();
    this.systemAsleep = state === "suspend";
    this.xray.setSuspended(state === "suspend");
    this.telemetry.record((session) => session.power(state));
    if (state === "suspend") void this.telemetry.persist();
  }

  private async pollLogin(challenge: AuthChallengeResponse, generation: number): Promise<void> {
    this.patch({ loginPending: true });
    try {
      await this.waitForLogin(challenge, generation);
    } finally {
      // The sign-in screen offers to start again once this attempt is over.
      if (generation === this.loginGeneration) this.patch({ loginPending: false });
    }
  }

  private async waitForLogin(challenge: AuthChallengeResponse, generation: number): Promise<void> {
    let intervalSeconds = clamp(challenge.pollIntervalSeconds, 2, 10);
    const expiresAt = Date.parse(challenge.expiresAt);
    while (generation === this.loginGeneration && Date.now() < expiresAt) {
      await delay(intervalSeconds * 1_000);
      if (generation !== this.loginGeneration) return;
      try {
        const status = await this.api.pollStatus(challenge.loginToken);
        intervalSeconds = clamp(status.pollIntervalSeconds ?? intervalSeconds, 2, 10);
        if (status.state === "pending") continue;
        if (status.state === "declined") {
          this.patch({ statusDetail: this.uiText("Вход отменён: выбрано другое число или нажато «Это не я»", "Sign-in was cancelled on the approving device.") });
          return;
        }
        if (status.state !== "authenticated" || !status.accessToken) {
          this.patch({ statusDetail: status.state === "denied" ? this.uiText("Вход отклонён", "Sign-in declined.") : this.uiText("Срок входа истёк", "The sign-in request expired.") });
          return;
        }
        await this.completeSignIn(status.accessToken, status.accountHint, generation);
        return;
      } catch (error) {
        this.addLog(`Ожидание входа: ${messageOf(error)}`);
      }
    }
    if (generation === this.loginGeneration) this.patch({ statusDetail: this.uiText("Срок входа истёк", "The sign-in request expired.") });
  }

  /** Stores the new session and loads the account, whichever way the sign-in came. */
  private async completeSignIn(accessToken: string, accountHint: unknown, generation: number): Promise<void> {
    if (accessToken.length < 32 || accessToken.length > 4_096) throw new Error(this.uiText("Некорректная сессия", "Invalid session."));
    await this.drop?.signedOut();
    await this.serviceRouteState.clear();
    this.xray.serviceRoutes?.stop();
    if (this.profile) delete this.profile.serviceRoutes;
    this.lastServiceRouteReport = null; this.lastServiceRouteReportAt = 0;
    this.patch({ serviceRoutes: null, serviceRouteDetails: [], serviceRouteNotice: null });
    if (generation !== this.loginGeneration) return;
    this.accessToken = accessToken;
    await this.secureStore.put("access_token", Buffer.from(accessToken));
    if (isAccountHint(accountHint)) await this.secureStore.put("account_hint", Buffer.from(accountHint));
    this.patch({ sessionAvailable: true, accessCheck: "loading", statusDetail: this.uiText("Проверяем доступ…", "Checking access…") });
    this.startLiveEvents();
    try {
      await this.refreshAccount();
    } catch (error) {
      if (!this.accessToken) throw error;
      this.addLog(`Синхронизация аккаунта: ${messageOf(error)}`);
    }
    this.refreshHomeRoadSoon();
    this.patch({ statusDetail: this.state.accessCheck === "accountError"
      ? this.uiText("Вход выполнен. Не удалось загрузить подписки", "Signed in. Could not load subscriptions.")
      : this.state.accessCheck === "profileError" || this.state.accessCheck === "deviceLimit" ? null : this.uiText("Вход выполнен", "Signed in.") });
  }

  private async loadTunnelProfile(subscriptionId: string, background = false): Promise<void> {
    const token = this.accessToken;
    const response = await this.withSession((accessToken) => this.api.tunnelProfile(accessToken, subscriptionId));
    if (this.guestConnection.active || this.accessToken !== token || this.state.selectedSubscriptionId !== subscriptionId) return;
    if (background && ["connecting", "reconnecting", "disconnecting"].includes(this.state.status)) return;
    if (this.routeProbeAbort || this.state.status === "connecting") this.cancelRouteProbes();
    const plaintext = decryptTunnelProfile(this.identity, response.profile);
    try {
      const profile = prepareTunnelProfile(plaintext, subscriptionId);
      if (this.profile?.subscriptionId !== profile.subscriptionId) this.externalSelected = null;
      retainExternalPool(profile, this.profile);
      this.externalProfileFetchedAt = Date.now();
      if (this.profile?.subscriptionId === profile.subscriptionId && this.profile.serviceRoutes) profile.serviceRoutes = this.profile.serviceRoutes;
      this.adoptPingProfile(profile);
      this.profile = profile;
      const selected = this.state.selectedServerId;
      const serverId = profile.servers.some((item) => item.id === selected)
        ? selected
        : this.bestServer(profile.servers)?.id ?? null;
      await this.secureStore.put("tunnel_profile", Buffer.from(JSON.stringify(profile)));
      if (serverId) await this.secureStore.put("selected_server", Buffer.from(serverId));
      this.patch({ servers: profile.servers, serverLatencies: this.displayedRouteLatencies(this.endpointLatencies, profile.servers),
        selectedServerId: serverId, selectedSubscriptionId: subscriptionId });
      await this.reconcileFavorites();
      void this.pingServers();
    } finally {
      plaintext.fill(0);
    }
  }

  private async backgroundTick(): Promise<void> {
    const now = Date.now();
    void this.endpointsStore.refresh(ENDPOINTS_REFRESH_MS).then(() => this.routingAssets.refresh());
    const stored = this.remoteStored;
    if (!stored || now - stored.fetchedAt >= stored.config.refreshAfterSeconds * 1_000) await this.refreshRemoteConfig();
    else await this.updateAnnouncements();
    if (!this.accessToken) return;
    if (!this.state.busy && this.state.selectedSubscriptionId && now - this.externalProfileFetchedAt >= 60 * 60_000) {
      await this.loadTunnelProfile(this.state.selectedSubscriptionId).catch(() => {});
    }
    if (now - this.lastAccountCheckAt >= ACCOUNT_CHECK_INTERVAL_MS) await this.checkAccount();
    if (!this.liveEvents?.active) this.startLiveEvents();
    if (now - this.lastHomeRoadAt >= HOME_ROAD_REFRESH_MS) this.refreshHomeRoadSoon();
    else this.recheckHomeRoad();
    if (Object.keys(this.pendingSync).length || now - this.lastSettingsSyncAt >= SETTINGS_SYNC_INTERVAL_MS) {
      await this.syncSettingsNow();
    }
  }

  private checkHomeSoon(): void {
    this.homeChain = this.homeChain.then(() => this.checkHome()).catch((error: unknown) => {
      this.addLog(`Levik Home: ${messageOf(error)}`);
    });
  }

  /**
   * Levik Home, docs/app-platform.md "Levik Home": tells the server that the
   * computer is at the account's home (it then takes no slot), and while the
   * home router's VPN protects the network, keeps the computer's VPN off
   * until it leaves.
   */
  private async checkHome(): Promise<void> {
    if (this.guestConnection.active) return;
    if (!this.accessToken) return;
    const now = Date.now();
    const asleep = this.homePolicy.asleep;
    const addresses = localAddresses().join(",");
    if (asleep && addresses !== this.homeAddresses) {
      await this.applyHome(this.homePolicy.left());
      return;
    }
    const connected = this.state.status === "connected";
    const interval = asleep ? HOME_TICK_MS : connected ? HOME_CONNECTED_SCAN_MS : HOME_IDLE_SCAN_MS;
    if (now - this.lastHomeScanAt < interval - 5_000 || !addresses) {
      await this.applyHome(this.homePolicy.silence(now));
      return;
    }
    this.lastHomeScanAt = now;
    const home = await this.listenForHome(now);
    await this.applyHome(this.homePolicy.heard(home, Date.now(), this.state.status === "connected", this.state.settings.sleepAtHome));
  }

  /** The account's home heard on this network, preferring one whose router protects it. */
  private async listenForHome(now: number): Promise<VerifiedHome | null> {
    const homes: VerifiedHome[] = [];
    for (const beacon of (await scanHomes()).filter((item) => beaconFresh(item, now))) {
      const home = await this.verifyHome(beacon);
      if (home) homes.push(home);
    }
    return homes.find(protects) ?? homes[0] ?? null;
  }

  /** One report per home and window: the answer does not change within it. */
  private async verifyHome(beacon: HomeBeacon): Promise<VerifiedHome | null> {
    const known = this.homeAnswers.get(beacon.homeId);
    if (known?.window === beacon.window) return known.home;
    let home: VerifiedHome | null;
    try {
      home = parseSighting(await this.withSession((token) => this.api.reportHomeSighting(token, beacon)));
    } catch (error) {
      this.addLog(`Levik Home: ${messageOf(error)}`);
      return null;
    }
    if (this.homeAnswers.size >= 16) this.homeAnswers.clear();
    this.homeAnswers.set(beacon.homeId, { window: beacon.window, home });
    return home;
  }

  private async applyHome(action: HomeAction): Promise<void> {
    if (action.kind === "sleep") {
      if (this.xray.serviceRoutes?.active) return;
      this.homeAddresses = localAddresses().join(",");
      this.addLog(`Levik Home: дома «${action.home}» VPN включён на роутере, Levik VPN отключается`);
      await this.stopConnection("system", "home");
      this.patch({ statusDetail: `Дома: «${action.home}» защищает VPN роутера. Levik VPN подключится, когда вы уйдёте` });
    } else if (action.kind === "wake") {
      this.homeAddresses = null;
      if (this.state.status !== "disconnected" || this.xray.isRunning()) return;
      this.addLog("Levik Home: вы ушли из дома, Levik VPN подключается");
      await this.connect("resume");
    }
  }

  /** «Пускать ко мне домой», docs/app-platform.md "Home road". */
  async setHomeRoad(enabled: boolean): Promise<void> {
    if (this.guestConnection.active) throw new Error(this.uiText("Сначала завершите гостевой режим.", "End guest mode first."));
    const task = this.homeRoadChain.then(async () => {
      const key = enabled ? (await this.homeRoadKey()).publicKey : null;
      const response = await this.withSession((token) => this.api.setRoadExit(token, key));
      await this.applyHomeRoad(response);
    });
    this.homeRoadChain = task.catch(() => {});
    await task;
  }

  private refreshHomeRoadSoon(): void {
    this.homeRoadChain = this.homeRoadChain.then(() => this.refreshHomeRoad()).catch((error: unknown) => {
      // The running exit keeps its token (valid for 30 days) until the website answers again.
      this.addLog(`Дорога домой: ${messageOf(error)}`);
    });
  }

  private async refreshHomeRoad(): Promise<void> {
    if (this.guestConnection.active) return;
    if (!this.accessToken) return;
    await this.applyHomeRoad(await this.withSession((token) => this.api.roadExit(token)));
  }

  private async applyHomeRoad(response: RoadExitResponse, rekeyed = false): Promise<void> {
    if (this.guestConnection.active) return;
    if (!this.accessToken) return;
    this.lastHomeRoadAt = Date.now();
    this.homeRoadAvailable = response.available === true;
    const hosts = new Set([...websiteHosts(), ...serviceEndpoints().apiOrigins.map((origin) => new URL(origin).hostname)]);
    const config = response.exit == null ? null : parseRoadExit(response.exit, hosts);
    if (response.exit != null && !config) this.addLog("Дорога домой: сайт прислал выход, который приложение не принимает");
    if (config && !rekeyed) {
      const key = await this.homeRoadKey();
      if (config.key !== key.publicKey) {
        // A new install or a new key: the website learns the public half, the devices' links follow.
        await this.applyHomeRoad(await this.withSession((token) => this.api.setRoadExit(token, key.publicKey)), true);
        return;
      }
    }
    await this.homeRoad.apply(config);
    this.patch({ homeRoad: this.homeRoadSnapshot() });
  }

  /** Another network may mean another interface for the «past the VPN» exit. */
  private recheckHomeRoad(): void {
    if (this.guestConnection.active) return;
    if (this.homeRoad.config?.mode !== "direct") return;
    this.homeRoadChain = this.homeRoadChain.then(async () => {
      const config = this.homeRoad.config;
      if (config?.mode === "direct") await this.homeRoad.apply(config);
    }).catch(() => {});
  }

  /** This computer's exit key: made once, kept in the secure store; the website gets the public half only. */
  private homeRoadKey(): Promise<RoadKey> {
    if (!this.homeRoadKeyPair) {
      const pair = (async () => {
        const stored = await this.secureStore.get("home_road_key");
        const restored = stored ? roadKeyFrom(stored.toString("utf8")) : null;
        if (restored) return restored;
        const created = createRoadKey();
        await this.secureStore.put("home_road_key", Buffer.from(created.privateKey));
        return created;
      })();
      this.homeRoadKeyPair = pair;
      pair.catch(() => {
        if (this.homeRoadKeyPair === pair) this.homeRoadKeyPair = null;
      });
    }
    return this.homeRoadKeyPair;
  }

  private homeRoadSnapshot(): HomeRoadSnapshot | null {
    if (!this.accessToken) return null;
    const config = this.homeRoad.config;
    return {
      available: this.homeRoadAvailable,
      enabled: config !== null,
      name: config?.name ?? null,
      mode: config?.mode ?? null,
      lanAccess: config?.lanAccess ?? false,
      status: this.homeRoad.status,
      detail: this.homeRoad.statusDetail,
    };
  }

  private async checkAccount(force = false): Promise<void> {
    if (!this.accessToken) return;
    if (!force && Date.now() - this.lastAccountCheckAt < 10_000) return;
    try {
      const response = await this.withSession((token) => this.api.account(token));
      this.lastAccountCheckAt = Date.now();
      this.patch({ account: mapAccount(response) });
      await this.checkExpiry();
    } catch (error) {
      this.addLog(`Проверка подписки: ${messageOf(error)}`);
    }
  }

  private startLiveEvents(): void {
    if (!this.accessToken) return;
    this.liveEvents?.start();
    // Signed in: this computer can receive files (docs/levik-drop.md "Platforms").
    void this.drop?.start();
  }

  /** docs/app-platform.md "Live events": every event names what to fetch again. */
  private handleLiveEvent(event: LiveEvent): void {
    switch (event) {
      case "ready":
      case "resync":
        void this.applyServiceRoutes().catch(() => {});
        this.runCommands();
        this.refreshNotices();
        this.refreshRemoteIfWatched();
        void this.refreshApprovals();
        void this.syncSettingsNow();
        void this.refreshRemoteConfig();
        void this.checkAccount();
        this.reportPresenceSoon(true);
        this.refreshHomeRoadSoon();
        this.drop?.refresh();
        break;
      case "drop":
        this.drop?.refresh();
        break;
      case "settings":
        void this.syncSettingsNow();
        break;
      case "config":
        void this.refreshRemoteConfig();
        break;
      case "devices":
        void this.checkAccount(true);
        this.drop?.refresh();
        this.refreshRemoteIfWatched();
        this.refreshHomeRoadSoon();
        break;
      case "road":
        this.refreshHomeRoadSoon();
        break;
      case "presence":
        this.refreshRemoteIfWatched();
        break;
      case "approvals":
        void this.refreshApprovals();
        break;
      case "commands":
        this.runCommands();
        this.refreshRemoteIfWatched();
        break;
      case "service_routes":
        void this.applyServiceRoutes().catch(() => this.patch({ serviceRouteNotice: this.uiText("Новые маршруты сохранены, но пока не применены.", "New routes were saved, but have not been applied yet.") }));
        break;
      case "rules":
        void this.applyAccountRules();
        break;
      case "notifications":
        this.refreshNotices();
        break;
    }
  }

  /**
   * The account's rules changed, docs/app-platform.md "Account rules". The
   * server folds them into the tunnel profile: fetch it and, while connected,
   * reconnect when the routing it carries changed.
   */
  private activeMainServer(): TunnelServer | null {
    if (!this.xray.serviceRoutes?.active) return this.selectedServer();
    const automaticId = this.xray.serviceRoutes.mainServerId;
    if (automaticId) return this.state.servers.find((server) => server.id === automaticId) ?? null;
    const exitId = this.xray.serviceRoutes.mainExitId;
    const pending = this.profile ? this.serviceRouteState.pending(this.profile.subscriptionId) : undefined;
    const policy = pending?.fingerprint === this.xray.serviceRoutes?.snapshot?.fingerprint ? pending : this.profile?.serviceRoutes;
    return policy && exitId ? this.profile!.servers.find((server) => serviceExitForServer(policy, server)?.exitId === exitId) ?? null : null;
  }

  private serviceConnectionDetail(server: TunnelServer | null): string {
    if (!this.xray.serviceRoutes?.active) return this.uiText(`Защищено через ${server?.name ?? "VPN"}`, `Protected through ${server?.name ?? "VPN"}`);
    const actual = this.activeMainServer();
    if (this.xray.serviceRoutes.smartAutoActive && !this.xray.serviceRoutes.policyActive) return this.uiText(`Защищено через ${actual?.name ?? server?.name ?? "VPN"}`, `Protected through ${actual?.name ?? server?.name ?? "VPN"}`);
    return actual ? this.uiText(`Основной VPN: ${actual.name}. Сервисные маршруты применяются отдельно.`, `Main VPN: ${actual.name}. Service routes apply separately.`)
      : this.uiText("Основной выход недоступен. Состояние отдельных маршрутов — в «Моих правилах».", "The main VPN exit is unavailable. Check My rules for individual routes.");
  }

  private disabledProtocols(): ReadonlySet<string> {
    const scoped = this.operatorProtocolRestrictions;
    return currentDisabledProtocols(this.remoteStored, scoped, scoped ? this.protocolHistory.networkKey() : null, Date.now());
  }

  private isProtocolDisabled(server: TunnelServer): boolean {
    return this.disabledProtocols().has(protocolOf(server));
  }

  private protocolRestrictedMessage(): string {
    return this.uiText(PROTOCOL_RESTRICTED_RU, PROTOCOL_RESTRICTED_EN);
  }

  private assertProtocolAllowed(server: TunnelServer): void {
    if (this.isProtocolDisabled(server)) throw new Error(this.protocolRestrictedMessage());
  }

  private buildAllowedTunnelConfig(profile: PreparedTunnelProfile, server: TunnelServer, settings = this.state.settings): Record<string, unknown> {
    const disabled = this.disabledProtocols();
    const protocols = new Set<string>([protocolOf(server)]);
    if ([...protocols].some((protocol) => disabled.has(protocol))) throw new Error(this.protocolRestrictedMessage());
    const servers = profile.servers.filter((candidate) => !disabled.has(protocolOf(candidate)));
    const now = Date.now();
    const { fragmentSniHosts } = currentSniTransportHints(this.remoteStored, now);
    const config = buildXrayConfig({ ...profile, servers }, server, settings, this.routingAssets.russianCidrs(),
      currentXhttpMuxHosts(this.remoteStored, now), fragmentSniHosts);
    this.tunnelFragmentHosts.set(config, fragmentSniHosts);
    const candidates = compiledServiceRoutes(config)?.automatic?.candidates ?? [];
    const byId = new Map(servers.map((candidate) => [candidate.id, candidate]));
    const installed = new Map<string, string>();
    for (const candidate of candidates) {
      const source = byId.get(candidate.id);
      if (source) {
        protocols.add(protocolOf(source));
        installed.set(source.id, mainServerSourceKey(source));
      }
    }
    this.installedMainSources.set(config, installed);
    this.tunnelProtocols.set(config, protocols);
    return config;
  }

  private assertTunnelProtocols(config: Record<string, unknown>): void {
    const disabled = this.disabledProtocols();
    const protocols = this.tunnelProtocols.get(config);
    if (protocols && [...protocols].some((protocol) => disabled.has(protocol))) throw new Error(this.protocolRestrictedMessage());
  }

  private async enforceProtocolRestrictions(): Promise<boolean> {
    if (this.protocolSwitching) return true;
    if (this.guestConnection.active || this.state.status !== "connected" || !this.lastConfig || !this.xray.isRunning()) return false;
    const disabled = this.disabledProtocols();
    const installed = this.tunnelProtocols.get(this.lastConfig);
    const active = this.activeMainServer() ?? this.selectedServer();
    const activeBlocked = active !== null && disabled.has(protocolOf(active));
    if (!activeBlocked && ![...(installed ?? [])].some((protocol) => disabled.has(protocol))) return false;
    const target = !activeBlocked && active ? active
      : this.state.settings.automaticServer ? this.bestServer(this.state.servers) : null;
    this.protocolSwitching = true;
    try {
      if (target) {
        await this.selectServer(target.id);
      } else {
        const replacement = this.stopTunnelForReplacement();
        const intent = this.connectionIntent;
        await replacement;
        if (this.connectionIntent !== intent) return true;
        this.lastConfig = null;
        void this.telemetry.finish("error", "protocol_disabled");
        this.patch({ status: "error", statusDetail: this.protocolRestrictedMessage(), sessionStartedAt: null, busy: false });
      }
    } catch (error) {
      this.addLog(`Отключение протокола: ${messageOf(error)}`);
    } finally {
      this.protocolSwitching = false;
    }
    return true;
  }

  private serviceProfileFor(server: TunnelServer): PreparedTunnelProfile {
    if (!this.profile) throw new Error(this.uiText("Профиль не загружен", "The VPN profile has not been loaded."));
    const profile = { ...this.profile };
    if (server.id.startsWith("external:")) { delete profile.serviceRoutes; return { ...profile, servers: [server] }; }
    if (!profile.serviceRoutes && !this.serviceRouteState.enrolled(profile.subscriptionId)) return profile;
    const key = serviceServerKey(server);
    const policy = key && !this.serviceRouteState.excluded(profile.subscriptionId, key)
      ? this.serviceRoutesRollback ? this.serviceRouteState.good(profile.subscriptionId) ?? profile.serviceRoutes
        : this.serviceRouteState.effective(profile.subscriptionId, key) ?? profile.serviceRoutes : undefined;
    if (policy && serviceExitForServer(policy, server)) profile.serviceRoutes = policy;
    else delete profile.serviceRoutes;
    return profile;
  }

  /** New resource failures preserve the last-good ordinary policy; protected connectivity remains independent. */
  private async refreshServiceRoutePolicy(server: TunnelServer): Promise<boolean> {
    if (this.guestConnection.active) return false;
    const profile = this.profile;
    if (server.id.startsWith("external:")) return false;
    if (this.serviceRoutesRollback || !profile || !this.accessToken) return false;
    await this.serviceRouteState.load().catch(() => {});
    if (!profile.serviceRoutes && !this.serviceRouteState.enrolled(profile.subscriptionId)
      && !flagEnabled(this.remoteStored?.config ?? null, "service_routes", this.identity.deviceId())) return false;
    const endpoint = extractServerEndpoint(server.outbound); const key = serviceServerKey(server);
    if (!endpoint || !key) return false;
    const previous = this.serviceRouteState.good(profile.subscriptionId) ?? profile.serviceRoutes;
    const token = this.accessToken;
    const intent = this.connectionIntent;
    const isCurrent = (): boolean => this.profile === profile && this.accessToken === token
      && this.connectionIntent === intent && this.selectedServer()?.id === server.id && !this.guestConnection.active;
    try {
      const response = await this.api.serviceRouteProfile(token, profile.subscriptionId,
        { address: endpoint.host, port: endpoint.port,
          protocol: "tuic" in server && server.tuic ? "tuic" : String(server.outbound.protocol) });
      if (!isCurrent()) return false;
      if (response.ok !== true || typeof response.applicable !== "boolean") throw new Error(this.uiText("Некорректный ответ политики", "The server returned an invalid routing policy."));
      if (!response.applicable) {
        await this.serviceRouteState.classified(profile.subscriptionId, key, false);
        if (!isCurrent()) return false;
        this.xray.serviceRoutes?.setPolicySuspended(true);
        if (previous) this.serviceRouteStatusChanged({ revision: previous.revision, fingerprint: previous.fingerprint,
          state: "suspended", routes: [], detail: "excluded_mode" });
        this.patch({ serviceRouteNotice: profile.ltePersonal?.entry === endpoint.host && endpoint.port === 443
          ? this.uiText("На основном LTE действуют только правила выделенного IP из загруженной подписки.", "Metered LTE uses only the dedicated IP rules in the loaded subscription.")
          : this.uiText("В текущем способе подключения сервисные маршруты не применяются.", "Service routes are not applied with the current connection mode.") });
        return false;
      }
      const policy = parseServiceRoutePolicy(response.profile);
      if (!policy || !serviceExitForServer(policy, server)) throw new Error(this.uiText("Политика сервисных маршрутов не получена", "The server did not return the service routing policy."));
      await this.serviceRouteState.classified(profile.subscriptionId, key, true);
      if (!isCurrent()) return false;
      this.serviceRouteState.propose(profile.subscriptionId, policy);
      this.xray.serviceRoutes?.setPolicySuspended(false);
      // The live-events stream reopens every 14 minutes and each "ready" asks
      // again. A policy the running core already carries is not a change, even
      // when it was never acknowledged (Smart Auto without rules stays pending):
      // restarting for it dropped every connection.
      const running = this.lastConfig ? compiledServiceRoutes(this.lastConfig)?.policy : undefined;
      const current = this.xray.isRunning()
        ? running?.fingerprint === policy.fingerprint
        : previous?.fingerprint === policy.fingerprint;
      if (current) this.xray.serviceRoutes?.acknowledgeRevision(policy);
      return !current;
    } catch {
      if (!isCurrent()) return false;
      this.patch({ serviceRouteNotice: previous
        ? this.uiText("Новые настройки недоступны. Сохраняются последние рабочие маршруты.", "New settings are unavailable. Keeping the last working routes.")
        : this.uiText("Сервисные маршруты ожидают загрузки; применение ещё не подтверждено.", "Service routes are waiting to load; activation is not confirmed yet.") });
      return false;
    }
  }

  private serviceRouteStatusChanged(status: ServiceRouteStatus): void {
    if (this.guestConnection.active) return;
    const profile = this.profile; const token = this.accessToken;
    if (!profile || !token) return;
    const candidates = [this.serviceRouteState.pending(profile.subscriptionId), this.serviceRouteState.good(profile.subscriptionId), profile.serviceRoutes];
    const policy = candidates.find((item) => item?.fingerprint === status.fingerprint);
    if (!policy) return;
    const details = status.routes.map((route) => {
      const rule = policy?.rules.find((item) => item.id === route.id);
      const exit = policy?.exits.find((item) => item.exitId === route.exitId);
      return { label: rule?.label ?? this.uiText("Сервисное правило", "Service rule"), state: route.state,
        exitName: route.state === "blocked" || route.state === "unavailable" ? this.uiText("Маршрут приостановлен", "Route paused")
          : exit ? `${exit.name} · ${exit.countryCode}` : rule?.route.kind === "direct" || route.state === "fallback"
            ? this.uiText("Напрямую", "Direct") : this.uiText("По общему режиму", "Default mode") };
    });
    this.patch({ serviceRoutes: status, serviceRouteDetails: details,
      ...(this.state.status === "connected" && this.xray.serviceRoutes?.active ? { statusDetail: this.serviceConnectionDetail(this.selectedServer()) } : {}) });
    void (async () => {
      const applied = await this.serviceRouteState.acknowledge(profile.subscriptionId, status);
      if (this.profile !== profile || this.accessToken !== token) return;
      if (applied) { profile.serviceRoutes = applied; this.patch({ serviceRouteNotice: null }); }
      const serialized = JSON.stringify(status); const now = Date.now();
      if (serialized === this.lastServiceRouteReport && now - this.lastServiceRouteReportAt < 120000) return;
      this.lastServiceRouteReport = serialized; this.lastServiceRouteReportAt = now;
      // Best-effort receipt must not expire a different account after a late 401.
      try { await this.api.reportServiceRoutes(token, status); }
      catch { if (this.accessToken === token && this.lastServiceRouteReport === serialized) this.lastServiceRouteReport = null; }
    })().catch(() => {
      if (this.profile === profile && this.accessToken === token) this.patch({ serviceRouteNotice: this.uiText("Маршруты работают, но сохранить подтверждение пока не удалось.", "Routes are active, but confirmation could not be saved yet.") });
    });
  }

  private applyServiceRoutes(): Promise<void> {
    if (!this.profile || !this.accessToken || this.guestConnection.active || this.serviceRoutesRollback) return Promise.resolve();
    if (this.state.busy) {
      if (!this.serviceRoutesRetry) this.serviceRoutesRetry = setTimeout(() => {
        this.serviceRoutesRetry = null; void this.applyServiceRoutes().catch(() => {});
      }, 1000);
      return Promise.resolve();
    }
    this.serviceRoutesApplying ??= this.applyServiceRoutesOnce().finally(() => { this.serviceRoutesApplying = null; });
    return this.serviceRoutesApplying;
  }

  private async applyServiceRoutesOnce(): Promise<void> {
    const profile = this.profile;
    const token = this.accessToken;
    const intent = this.connectionIntent;
    if (!profile || !token) return;
    const server = this.selectedServer();
    if (!server) return;
    const changed = await this.refreshServiceRoutePolicy(server);
    const isCurrent = (): boolean => this.profile === profile && this.accessToken === token
      && this.connectionIntent === intent && this.selectedServer()?.id === server.id && !this.guestConnection.active;
    if (!isCurrent()) return;
    const candidateProfile = this.serviceProfileFor(server); const policy = candidateProfile.serviceRoutes;
    if (!changed || !policy || !serviceExitForServer(policy, server) || !this.xray.isRunning()) return;
    const candidate = this.buildAllowedTunnelConfig(candidateProfile, server);
    const compiled = compiledServiceRoutes(candidate);
    if (compiled && ["unsupported", "error", "suspended"].includes(compiled.status.state)) {
      this.serviceRouteStatusChanged(compiled.status); this.serviceRouteState.discard(profile.subscriptionId);
      this.patch({ serviceRouteNotice: this.uiText("Новые правила сохранены, но этот способ подключения пока не может их применить.", "New rules were saved, but this connection mode cannot apply them yet.") });
      return;
    }
    try { await validateServiceRouteConfig(this.xray.executablePath(), candidate); }
    catch {
      this.serviceRouteStatusChanged({ revision: policy.revision, fingerprint: policy.fingerprint,
        state: "error", routes: [], detail: "config_invalid" });
      this.serviceRouteState.discard(profile.subscriptionId);
      this.patch({ serviceRouteNotice: this.uiText("Новые правила не прошли проверку; сохранены предыдущие рабочие маршруты.", "New rules failed validation; keeping the previous working routes.") });
      return;
    }
    if (!isCurrent() || !this.xray.isRunning()) return;
    const replacement = this.stopTunnelForReplacement();
    const replacementIntent = this.connectionIntent;
    await replacement;
    if (this.connectionIntent !== replacementIntent) return;
    const connecting = this.connect();
    const connectIntent = this.connectionIntent;
    try {
      await connecting;
      if (this.connectionIntent !== connectIntent) return;
      if (this.xray.serviceRoutes?.snapshot?.state === "error") throw new Error(this.uiText("API не подтвердил применение маршрутов", "The server did not confirm the new routes."));
    } catch (error) {
      if (this.connectionIntent !== connectIntent) return;
      this.serviceRouteState.discard(profile.subscriptionId);
      if (this.profile === profile) {
        if (this.xray.isRunning()) await this.stopTunnelForReplacement();
        this.serviceRoutesRollback = true;
        try { await this.connect(); } finally { this.serviceRoutesRollback = false; }
      }
      this.patch({ serviceRouteNotice: this.uiText("Новая конфигурация не запустилась; восстановлены предыдущие маршруты.", "The new configuration failed to start; restored the previous routes.") });
      throw error;
    }
  }

  private applyAccountRules(): Promise<void> {
    // Two notices of one change must not both see the old rules and reconnect twice.
    this.accountRulesRun = this.accountRulesRun.then(() => this.applyAccountRulesNow());
    return this.accountRulesRun;
  }

  private async applyAccountRulesNow(): Promise<void> {
    if (this.guestConnection.active) return;
    const subscriptionId = this.state.selectedSubscriptionId;
    if (!this.accessToken || !subscriptionId || this.state.busy) return;
    const before = ruleRoutingKey(this.profile);
    try {
      await this.loadTunnelProfile(subscriptionId);
      if (this.guestConnection.active || ruleRoutingKey(this.profile) === before || !this.xray.isRunning()) return;
      this.addLog("Правила аккаунта изменились: переподключение");
      await this.stopTunnelForReplacement();
      await this.connect();
    } catch (error) {
      this.addLog(`Правила аккаунта: ${messageOf(error)}`);
    }
  }

  // LevikDrop, docs/levik-drop.md ------------------------------------------------------

  async refreshDrop(): Promise<void> {
    await this.drop?.refreshNow();
  }

  async sendDropFiles(deviceId: string, paths: readonly string[]): Promise<void> {
    if (!this.drop) throw new Error(this.uiText("Передача файлов ещё не готова", "File transfer is not ready yet."));
    await this.drop.send(deviceId, paths);
  }

  async answerDrop(transferId: string, answer: DropAnswer, code: string | null): Promise<void> {
    await this.drop?.answer(transferId, answer, code);
  }

  async controlDrop(transferId: string, action: DropControl): Promise<void> {
    await this.drop?.control(transferId, action);
  }

  setDropFolder(folder: string): void {
    if (this.drop) this.drop.folder = folder;
  }

  dropSavedFile(transferId: string): string | null {
    return this.drop?.savedFile(transferId) ?? null;
  }

  /** The website's LevikDrop routes for this session; withSession clears an expired one. */
  private dropApi(): DropApi {
    const request = async <Result>(operation: (token: string) => Promise<Result>): Promise<Result> => {
      const owner = this.requireToken();
      const result = await this.withSession(operation);
      if (this.accessToken !== owner) throw new Error(this.uiText("Сессия передачи файлов изменилась", "The file transfer session has changed."));
      return result;
    };
    return {
      presence: (key) => request((token) => this.api.dropPresence(token, key)),
      clearPresence: async () => {
        const token = this.accessToken;
        if (token) await this.api.clearDropPresence(token);
      },
      devices: () => request((token) => this.api.dropDevices(token)),
      transfers: () => request((token) => this.api.dropTransfers(token)),
      create: (offer) => request((token) => this.api.createDropTransfer(token, offer)),
      update: (step) => request((token) => this.api.updateDropTransfer(token, step)),
    };
  }

  /** The account's apps for the remote; events keep the list current for a while. */
  async refreshRemote(watch = true): Promise<void> {
    if (!this.accessToken) return;
    if (watch) this.remoteWatchedUntil = Date.now() + REMOTE_WATCH_MS;
    const response = await this.withSession((token) => this.api.remoteDevices(token));
    const commands = parseIssuedCommands(response.commands);
    const notes = { ...this.state.remote.notes };
    for (const command of commands) {
      const key = this.replyKeys.get(command.id);
      if (!key || !isFinalState(command.state)) continue;
      this.replyKeys.delete(command.id);
      const link = command.state === "done" && command.detail ? openReply(key, command.detail) : null;
      if (link) notes[command.id] = link;
    }
    this.patch({ remote: { devices: parseRemoteDevices(response.devices), commands, notes, loadedAt: Date.now() } });
  }

  private refreshRemoteIfWatched(): void {
    if (Date.now() >= this.remoteWatchedUntil) return;
    void this.refreshRemote(false).catch((error: unknown) => this.addLog(`Пульт: ${messageOf(error)}`));
  }

  /** Asks another app of the account to do something; there is no command to disconnect. */
  async sendRemoteCommand(deviceId: string, command: RemoteCommand): Promise<void> {
    if (!isRemoteCommand(command)) throw new Error("Неизвестная команда");
    if (!this.state.remote.devices.some((item) => item.deviceId === deviceId && item.remote)) {
      throw new Error(this.uiText("Устройство недоступно для пульта", "The device is unavailable for remote control."));
    }
    const reply = command === "collect_diagnostics" ? createReplyKey() : null;
    const response = await this.withSession((token) => this.api.issueCommand(token, deviceId, command, reply?.replyKey ?? null));
    const [issued] = parseIssuedCommands([response.command]);
    if (issued && reply) this.replyKeys.set(issued.id, reply.privateKey);
    await this.refreshRemote(false);
  }

  /** A diagnostics link opened with this app's key; nothing else can be opened this way. */
  remoteNote(commandId: string): string {
    const link = this.state.remote.notes[commandId];
    if (!link) throw new Error(this.uiText("Диагностика недоступна", "Diagnostics are unavailable."));
    return link;
  }

  /**
   * Takes the account's due notices, docs/app-platform.md "Notifications",
   * and shows each once. Taking them is what keeps Telegram from repeating them.
   */
  private refreshNotices(): void {
    this.noticeChain = this.noticeChain
      .then(() => this.takeNotices())
      .catch((error: unknown) => this.addLog(`Уведомления: ${messageOf(error)}`));
  }

  private async takeNotices(): Promise<void> {
    if (!this.accessToken) return;
    const response = await this.withSession((token) => this.api.takeNotifications(token));
    for (const notice of parseAccountNotices(response.notifications)) {
      if (this.shownNotices.has(notice.id)) continue;
      this.shownNotices.add(notice.id);
      if (this.shownNotices.size > MAX_HANDLED_COMMANDS) {
        const oldest = this.shownNotices.values().next().value;
        if (oldest !== undefined) this.shownNotices.delete(oldest);
      }
      this.emit("notify", { title: notice.title, body: notice.body, tab: "profile", cabinet: notice.cabinet });
    }
  }

  /** Runs the commands sent to this Mac, one at a time, docs/app-platform.md "Remote". */
  private runCommands(): void {
    this.commandChain = this.commandChain
      .then(() => this.takeAndRunCommands())
      .catch((error: unknown) => this.addLog(`Пульт: ${messageOf(error)}`));
  }

  private async takeAndRunCommands(): Promise<void> {
    if (!this.accessToken) return;
    const response = await this.withSession((token) => this.api.takeCommands(token));
    for (const command of parseDeliveredCommands(response.commands)) {
      if (this.handledCommands.has(command.id)) continue;
      this.handledCommands.add(command.id);
      if (this.handledCommands.size > MAX_HANDLED_COMMANDS) {
        const oldest = this.handledCommands.values().next().value;
        if (oldest !== undefined) this.handledCommands.delete(oldest);
      }
      const outcome = await this.executeCommand(command);
      await this.withSession((token) => this.api.commandResult(token, command.id, outcome.result, outcome.detail))
        .catch((error: unknown) => this.addLog(`Пульт: ${messageOf(error)}`));
      const helped = command.fromFamily && outcome.result === "done" ? this.noticeCopy.familyHelpDetail[command.command] : undefined;
      if (helped) this.emit("notify", { title: this.noticeCopy.familyHelp, body: helped, tab: "home" });
    }
  }

  private async executeCommand(command: DeliveredCommand): Promise<{ result: "done" | "failed" | "unsupported"; detail: string | null }> {
    if (this.guestConnection.active) return { result: "unsupported", detail: "Сейчас используется гостевое подключение через телефон." };
    // Only the fixed list runs; a disconnect or anything else is refused here too.
    if (!isRemoteCommand(command.command)) return { result: "unsupported", detail: null };
    if (command.fromFamily && !allowedFromFamily(command.command)) return { result: "unsupported", detail: null };
    this.addLog(`Пульт: ${REMOTE_COMMAND_LABELS[command.command]}`);
    try {
      switch (command.command) {
        case "connect":
          if (this.state.status === "connected" || this.state.status === "connecting" || this.xray.isRunning()) {
            return { result: "done", detail: "already_connected" };
          }
          if (this.state.busy) return { result: "failed", detail: "busy" };
          await this.connect("user");
          this.emit("notify", { title: this.noticeCopy.connected, body: this.noticeCopy.connectedDetail, tab: "home" });
          return { result: "done", detail: null };
        case "auto_server": {
          const intent = this.connectionIntent, token = this.accessToken, profile = this.profile;
          const current = () => intent === this.connectionIntent && token === this.accessToken
            && profile === this.profile && this.state.settings.automaticServer && !this.guestConnection.active;
          if (!this.state.settings.automaticServer) await this.updateSettings({ automaticServer: true });
          if (!current()) return { result: "failed", detail: "cancelled" };
          if (this.xray.isRunning() && this.state.status === "connected") {
            await this.pingServers();
            if (!current() || !this.xray.isRunning() || this.state.status !== "connected") {
              return { result: "failed", detail: "cancelled" };
            }
            const best = this.bestServer(this.state.servers);
            if (best && best.id !== this.state.selectedServerId) await this.selectServer(best.id);
          }
          return { result: "done", detail: null };
        }
        case "refresh_profile":
          if (this.state.busy) return { result: "failed", detail: "busy" };
          await this.refreshAccount();
          return { result: "done", detail: null };
        case "check_update": {
          if (!this.updater) return { result: "unsupported", detail: null };
          await this.updater.check(false);
          const update = this.state.update;
          if ((update.status === "available" || update.status === "downloaded") && update.version) {
            return { result: "done", detail: `available:${update.version}` };
          }
          return update.status === "upToDate"
            ? { result: "done", detail: "up_to_date" }
            : { result: "failed", detail: "update_check_failed" };
        }
        case "collect_diagnostics": {
          if (!command.replyKey) return { result: "failed", detail: null };
          const link = await this.createSupportReport(false);
          this.emit("notify", {
            title: this.noticeCopy.diagnosis,
            body: this.noticeCopy.diagnosisDetail,
            tab: "profile",
          });
          return { result: "done", detail: sealForReply(command.replyKey, link) };
        }
      }
    } catch (error) {
      this.addLog(`Пульт: ${messageOf(error)}`);
      return { result: "failed", detail: null };
    }
  }

  /** Fetches sign-ins waiting for approval; a new one also gets a notification. */
  private async refreshApprovals(): Promise<void> {
    if (!this.accessToken) return;
    if (this.approvalsTimer) clearTimeout(this.approvalsTimer);
    this.approvalsTimer = null;
    let approvals: PendingApproval[];
    try {
      approvals = parseApprovals((await this.withSession((token) => this.api.approvals(token))).approvals);
    } catch (error) {
      this.addLog(`Запросы на вход: ${messageOf(error)}`);
      return;
    }
    const known = new Set(this.state.pendingApprovals.map((approval) => approval.id));
    this.patch({ pendingApprovals: approvals });
    for (const approval of approvals) {
      if (known.has(approval.id)) continue;
      this.emit("notify", {
        title: this.noticeCopy.approveLogin,
        body: this.noticeCopy.approveLoginDetail(approval.platformLabel, approval.deviceName),
        tab: "home",
      });
    }
    // Drop each request when it expires, even without another event.
    const next = Math.min(...approvals.map((approval) => Date.parse(approval.expiresAt)));
    if (Number.isFinite(next)) {
      this.approvalsTimer = setTimeout(() => void this.refreshApprovals(), Math.max(1_000, next - Date.now() + 1_000));
    }
  }

  async answerApproval(id: string, number: number | null): Promise<ApprovalAnswerResult> {
    const approval = this.state.pendingApprovals.find((item) => item.id === id);
    if (!approval || !isApprovalAnswer(approval, number)) throw new Error(this.uiText("Запрос на вход уже обработан или истёк", "The sign-in request has already been answered or has expired."));
    try {
      const response = await this.withSession((token) => this.api.decideApproval(token, id, number));
      return response.state === "approved" ? "approved" : "declined";
    } catch (error) {
      if (error instanceof MobileApiError && error.status === 404) throw new Error(this.uiText("Запрос на вход уже обработан или истёк", "The sign-in request has already been answered or has expired."));
      throw error;
    } finally {
      this.patch({ pendingApprovals: this.state.pendingApprovals.filter((item) => item.id !== id) });
      void this.refreshApprovals();
    }
  }

  /** Coalesces state changes; "force" also repeats an unchanged report. */
  private reportPresenceSoon(force = false): void {
    // Only between initialize() and shutdown().
    if (!this.presenceKeepalive) return;
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      this.presenceChain = this.presenceChain.then(() => this.sendPresence(force)).catch((error: unknown) => {
        this.addLog(`Статус устройства: ${messageOf(error)}`);
      });
    }, PRESENCE_DEBOUNCE_MS);
  }

  private async sendPresence(force: boolean): Promise<void> {
    if (!this.accessToken) return;
    if (!this.state.settings.sharePresence) {
      await this.withdrawPresence();
      return;
    }
    const report = presenceReport(this.state.status, this.activeMainServer());
    const fresh = Date.now() - this.sentPresenceAt < PRESENCE_REFRESH_MS - 10_000;
    if (!force && fresh && samePresence(this.sentPresence, report)) return;
    const result = await this.withSession((token) => this.api.reportPresence(token, report));
    this.sentPresence = result.shared ? report : null;
    this.sentPresenceAt = Date.now();
  }

  /** Best effort: the server forgets this computer on its own three minutes later. */
  private async withdrawPresence(): Promise<void> {
    const token = this.accessToken;
    if (!token || !this.sentPresence) return;
    this.sentPresence = null;
    await this.api.clearPresence(token).catch(() => {});
  }

  private stopPresence(): void {
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    this.presenceTimer = null;
    if (this.presenceKeepalive) clearInterval(this.presenceKeepalive);
    this.presenceKeepalive = null;
  }

  private refreshRemoteConfig(): Promise<void> {
    this.remoteRefresh ??= (async () => {
      const outside = !this.tunnelActive();
      const network = outside ? this.protocolHistory.networkKey() : null;
      const fetched = await this.remoteConfig.fetch();
      if (!fetched) return;
      const at = Date.now();
      const throughTunnel = !outside || this.tunnelActive();
      if (!throughTunnel && network && network === this.protocolHistory.networkKey()) {
        const protocols = fetched.config.disabledProtocols?.operator;
        this.operatorProtocolRestrictions = protocols?.length ? { network, fetchedAt: at, protocols } : null;
      }
      this.remoteStored = mergeFetched(this.remoteStored, fetched, at, throughTunnel);
      await this.enforceProtocolRestrictions();
      await this.remoteConfigStore.save(this.remoteStored);
      void this.applyServiceRoutes().catch(() => {});
      await this.updateAnnouncements();
      void this.checkMaintenance();
    })().catch((error: unknown) => {
      this.addLog(`Конфигурация приложения: ${messageOf(error)}`);
    }).finally(() => {
      this.remoteRefresh = null;
    });
    return this.remoteRefresh;
  }

  private tunnelActive(): boolean {
    return this.xray.isRunning() || this.killSwitch.isActive() ||
      ["connecting", "connected", "reconnecting", "disconnecting"].includes(this.state.status);
  }

  private announcements(): AppAnnouncement[] {
    return visibleAnnouncements(this.remoteStored?.config ?? null, this.notices.dismissed(), Date.now())
      .map((item) => item.linkUrl && !isAllowedExternalUrl(item.linkUrl) ? { ...item, linkUrl: null } : item);
  }

  private async updateAnnouncements(): Promise<void> {
    const visible = this.announcements();
    if (JSON.stringify(visible) !== JSON.stringify(this.state.announcements)) this.patch({ announcements: visible });
    const notified = this.notices.notified();
    const fresh = visible.filter((item) => item.notify && !notified.has(`announcement:${item.id}`));
    if (!fresh.length) return;
    await this.notices.remember(fresh.map((item) => `announcement:${item.id}`));
    for (const item of fresh) this.emit("notify", { title: item.title, body: item.body, tab: "home" });
  }

  private async checkExpiry(): Promise<void> {
    // Signed in, the account's reminders before the end come from the notification center.
    const due = expiryNotices(this.state.account?.subscriptions ?? [], this.notices.notified(), Date.now(), this.locale)
      .filter((item) => !this.accessToken || item.milestone === "expired");
    if (!due.length) return;
    await this.notices.remember(due.map((item) => item.key));
    for (const item of due) this.emit("notify", item.notice);
  }

  private async loadSyncState(): Promise<void> {
    const raw = await this.loadString("settings_sync");
    if (!raw) return;
    try {
      const value: unknown = JSON.parse(raw);
      const record = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
      const revision = record.revision;
      this.settingsRevision = typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0 ? revision : 0;
      this.pendingSync = parsePending(record.pending);
      this.favoritesJoined = record.favoritesJoined === true;
      this.favoriteReconciledLocal = new Set(Array.isArray(record.favoriteLocal)
        ? record.favoriteLocal.filter((id): id is string => typeof id === "string").slice(0, 200)
        : []);
    } catch {
      await this.secureStore.remove("settings_sync");
    }
  }

  private async saveSyncState(): Promise<void> {
    await this.secureStore.put("settings_sync", Buffer.from(JSON.stringify({
      revision: this.settingsRevision,
      pending: this.pendingSync,
      favoritesJoined: this.favoritesJoined,
      favoriteLocal: [...this.favoriteReconciledLocal],
    })));
  }

  private async recordSyncedChanges(previous: AppSettings, next: AppSettings): Promise<void> {
    if (previous.syncSettings !== next.syncSettings) {
      // Turning sync on joins the account's settings; turning it off forgets unsent edits.
      this.settingsRevision = 0;
      this.pendingSync = {};
      this.favoritesJoined = false;
      await this.saveSyncState();
      this.patch({ settingsSyncedAt: null });
      if (next.syncSettings) void this.syncSettingsNow();
      return;
    }
    if (!next.syncSettings) return;
    const changes = syncedChanges(previous, next);
    // Until the first exchange joins them, favourites are not edits of the account's list.
    if (!this.favoritesJoined) delete changes.favoriteNodes;
    const dropPendingProvider = previous.dnsServer !== next.dnsServer && !dnsProviderFor(next.dnsServer) && this.pendingSync.dnsProvider !== undefined;
    if (!Object.keys(changes).length && !dropPendingProvider) return;
    this.pendingSync = { ...this.pendingSync, ...changes };
    if (dropPendingProvider) delete this.pendingSync.dnsProvider;
    await this.saveSyncState();
    if (this.settingsPushTimer) clearTimeout(this.settingsPushTimer);
    this.settingsPushTimer = setTimeout(() => {
      this.settingsPushTimer = null;
      void this.syncSettingsNow();
    }, SETTINGS_PUSH_DELAY_MS);
  }

  /** One exchange with the account at a time; failures wait for the next attempt. */
  private syncSettingsNow(): Promise<void> {
    this.settingsSyncChain = this.settingsSyncChain
      .then(() => this.exchangeSettings())
      .catch((error: unknown) => this.addLog(`Синхронизация настроек: ${messageOf(error)}`));
    return this.settingsSyncChain;
  }

  private async exchangeSettings(): Promise<void> {
    if (!this.state.settings.syncSettings || !this.accessToken) return;
    const config = this.remoteStored?.config;
    const releaseSupportsDns = config !== undefined && flagEnabled(config, "sync_dns_provider", this.identity.deviceId());
    const compatible = (settings: SyncedSettings): SyncedSettings => {
      const payload = { ...settings };
      if (!releaseSupportsDns) delete payload.dnsProvider;
      return payload;
    };
    const sent = compatible(this.pendingSync);
    let document = parseSettingsDocument(Object.keys(sent).length
      ? await this.withSession((token) => this.api.updateSettings(token, sent))
      : await this.withSession((token) => this.api.settings(token)));
    if (document?.revision === 0) {
      // Nothing saved for this account yet: this computer's settings become the shared ones.
      const seed = compatible(portableSettings(this.state.settings));
      document = parseSettingsDocument(await this.withSession((token) => this.api.updateSettings(token, seed)));
    }
    if (!document) throw new Error(this.uiText("Сервер вернул некорректные настройки", "The server returned invalid settings."));
    this.pendingSync = withoutConfirmed(this.pendingSync, sent);
    if (!this.favoritesJoined) await this.joinFavorites(document.settings.favoriteNodes ?? undefined);
    this.settingsRevision = document.revision;
    await this.saveSyncState();
    this.lastSettingsSyncAt = Date.now();
    if (!this.state.settings.syncSettings) return;
    const patch = remotePatch(this.state.settings, compatible(document.settings), this.pendingSync);
    if (Object.keys(patch).length) {
      this.addLog(`Настройки синхронизированы с аккаунтом: ${Object.keys(patch).join(", ")}`);
      await this.updateSettings(patch, "sync");
    }
    this.patch({ settingsSyncedAt: Date.now() });
    if (Object.keys(compatible(this.pendingSync)).length) this.schedulePushIfIdle();
  }

  /**
   * The first exchange that includes this computer's favourites keeps those of
   * both sides; before this computer has a list, the account's becomes its own.
   */
  private async joinFavorites(theirs: string | undefined): Promise<void> {
    const mine = this.state.settings.favoriteNodes;
    if (mine === null) {
      if (theirs !== undefined) await this.updateSettings({ favoriteNodes: theirs }, "sync");
      return;
    }
    const joined = theirs === undefined ? mine : unionNodeLists(mine, theirs);
    if (joined !== mine) await this.updateSettings({ favoriteNodes: joined }, "sync");
    if (joined !== theirs) this.pendingSync = { ...this.pendingSync, favoriteNodes: joined };
    this.favoritesJoined = true;
    await this.saveSyncState();
  }

  private schedulePushIfIdle(): void {
    if (this.settingsPushTimer) return;
    this.settingsPushTimer = setTimeout(() => {
      this.settingsPushTimer = null;
      void this.syncSettingsNow();
    }, SETTINGS_PUSH_DELAY_MS);
  }

  /** Brings this computer's favourites and the account's node list together (favoriteNodes.ts). */
  private async reconcileFavorites(): Promise<void> {
    if (this.reconcilingFavorites || !this.state.servers.length) return;
    this.reconcilingFavorites = true;
    try {
      const settings = this.state.settings;
      const result = reconcileFavorites(
        { nodes: parseNodeList(settings.favoriteNodes), reconciledLocal: this.favoriteReconciledLocal },
        new Set(settings.favoriteServerIds),
        serversByNode(this.state.servers),
      );
      const nodes = canonicalNodeList(result.nodes);
      const ids = [...result.local];
      this.favoriteReconciledLocal = result.local;
      await this.saveSyncState();
      const sameIds = ids.length === settings.favoriteServerIds.length && settings.favoriteServerIds.every((id) => result.local.has(id));
      if (nodes === settings.favoriteNodes && sameIds) return;
      await this.updateSettings({ favoriteServerIds: ids, favoriteNodes: nodes });
    } finally {
      this.reconcilingFavorites = false;
    }
  }

  private async loadIdentity(): Promise<DeviceIdentity> {
    const raw = await this.secureStore.get("device_identity");
    if (raw) {
      try {
        return DeviceIdentity.restore(JSON.parse(raw.toString("utf8")) as SerializedIdentity);
      } finally {
        raw.fill(0);
      }
    }
    const identity = DeviceIdentity.create();
    await this.secureStore.put("device_identity", Buffer.from(JSON.stringify(identity.serialize())));
    return identity;
  }

  private async loadProfile(): Promise<PreparedTunnelProfile | null> {
    await this.serviceRouteState.load().catch(() => {});
    const raw = await this.secureStore.get("tunnel_profile");
    if (!raw) return null;
    try {
      const value = JSON.parse(raw.toString("utf8")) as PreparedTunnelProfile;
      if (Array.isArray(value.servers) && removeDesktopExternalPool(value)) {
        await this.secureStore.put("tunnel_profile", Buffer.from(JSON.stringify(value)));
        const selected = await this.loadString("selected_server");
        if (selected === EXTERNAL_AUTO_ID || selected?.startsWith("external:")) await this.secureStore.remove("selected_server");
      }
      const serviceRoutes = parseServiceRoutePolicy(value.serviceRoutes);
      const good = this.serviceRouteState.good(value.subscriptionId) ?? serviceRoutes;
      if (good) value.serviceRoutes = good;
      return Array.isArray(value.servers) && typeof value.subscriptionId === "string" ? value : null;
    } catch {
      await this.secureStore.remove("tunnel_profile");
      return null;
    } finally {
      raw.fill(0);
    }
  }

  private async loadSettings(): Promise<AppSettings> {
    const raw = await this.secureStore.get("settings");
    if (!raw) return DEFAULT_SETTINGS;
    try {
      const persisted = JSON.parse(raw.toString("utf8")) as PersistedSettings;
      const migrated = persisted.settingsSchemaVersion === SETTINGS_SCHEMA_VERSION
        ? persisted
        : { ...persisted, routingMode: "global" as const };
      const settings = validateSettings({ ...DEFAULT_SETTINGS, ...migrated });
      if (persisted.settingsSchemaVersion !== SETTINGS_SCHEMA_VERSION) {
        await this.secureStore.put("settings", Buffer.from(JSON.stringify(serializeSettings(settings))));
      }
      return settings;
    } catch {
      return DEFAULT_SETTINGS;
    } finally {
      raw.fill(0);
    }
  }

  private async loadString(name: string): Promise<string | null> {
    const raw = await this.secureStore.get(name);
    if (!raw) return null;
    try {
      return raw.toString("utf8");
    } finally {
      raw.fill(0);
    }
  }

  private async clearLocalSession(statusDetail: string | null): Promise<void> {
    this.clearPause();
    this.cancelRouteProbes();
    this.invalidateRouteMeasurements();
    this.lastWorkingServerId = null;
    if (this.serviceRoutesRetry) clearTimeout(this.serviceRoutesRetry);
    this.serviceRoutesRetry = null;
    await this.serviceRouteState.clear();
    await this.drop?.signedOut();
    this.liveEvents?.stop();
    this.homeRoadAvailable = false;
    this.lastHomeRoadAt = 0;
    await this.homeRoad.stop();
    this.replyKeys.clear();
    this.remoteWatchedUntil = 0;
    if (this.approvalsTimer) clearTimeout(this.approvalsTimer);
    this.approvalsTimer = null;
    this.sentPresence = null;
    this.accessToken = null;
    this.adoptPingProfile(null);
    this.profile = null;
    this.externalSelected = null;
    this.lastServiceRouteReport = null;
    this.patch({ serviceRoutes: null, serviceRouteNotice: null, serviceRouteDetails: [] });
    this.lastConfig = null;
    this.lastTrustTunnel = undefined;
    this.lastTuic = undefined;
    this.settingsRevision = 0;
    this.pendingSync = {};
    // The next account's list takes over; favourites starred here join it as edits.
    this.favoritesJoined = false;
    this.favoriteReconciledLocal = new Set();
    if (this.state.settings.favoriteNodes !== null) {
      this.state.settings = { ...this.state.settings, favoriteNodes: null };
      await this.secureStore.put("settings", Buffer.from(JSON.stringify(serializeSettings(this.state.settings))));
    }
    if (this.settingsPushTimer) clearTimeout(this.settingsPushTimer);
    this.settingsPushTimer = null;
    // The next account's exit gets a key of its own.
    this.homeRoadKeyPair = null;
    await Promise.all([
      this.secureStore.remove("access_token"),
      this.secureStore.remove("home_road_key"),
      this.secureStore.remove("tunnel_profile"),
      this.secureStore.remove("selected_server"),
      this.secureStore.remove("settings_sync"),
    ]);
    this.cancelDiagnosis();
    this.lastDiagnosis = null;
    this.refreshOnReturn = false;
    this.refreshIpOnReturn = false;
    this.patch({
      settingsSyncedAt: null,
      pendingApprovals: [],
      remote: { devices: [], commands: [], notes: {}, loadedAt: null },
      loginPending: false,
      sessionAvailable: false,
      account: null,
      accessCheck: "ready",
      servers: [],
      serverLatencies: {},
      selectedServerId: null,
      selectedSubscriptionId: null,
      statusDetail,
      homeRoad: null,
    });
  }

  private bindCoreEvents(): void {
    this.xray.on("log", (line) => this.addLog(line));
    this.xray.on("exit", (code, expected) => this.handleCoreExit(code, expected));
    this.xray.on("health", (codes) => this.telemetry.record((session) => {
      if (codes) session.probeFailed(codes);
      else session.probeSucceeded();
    }));
    this.xray.on("unhealthy", () => { this.unhealthyExit = true; });
    this.xray.on("serviceRoutes", (status) => this.serviceRouteStatusChanged(status));
    this.xray.on("stats", (downloadBytes, uploadBytes) => this.handleTrafficStats(downloadBytes, uploadBytes));
  }

  private handleCoreExit(code: number | null, expected: boolean): void {
    const unhealthy = this.unhealthyExit;
    this.unhealthyExit = false;
    // A tunnel stopped for failing traffic checks is already in the timeline as probe failures.
    if (!expected && !unhealthy) this.telemetry.record((session) => session.coreExit(code, false));
    this.handleXrayExit(code, expected, unhealthy ? "gave_up" : "core_exited");
  }

  private handleXrayExit(code: number | null, expected: boolean, endCode: "core_exited" | "gave_up" = "gave_up"): void {
    if (this.guestConnection.active) { if (!expected) this.guestConnection.coreExited(); return; }
    if (expected) return;
    this.patch({ status: "reconnecting", statusDetail: `Туннель остановлен (код ${code ?? "?"}). Восстановление…` });
    if (!this.state.settings.autoReconnect || !this.lastConfig) {
      this.patch({ status: "error", statusDetail: this.uiText("VPN-туннель неожиданно остановлен", "The VPN tunnel stopped unexpectedly."), sessionStartedAt: null });
      this.telemetry.record((session) => session.recovery(this.state.settings.killSwitch ? "lockdown" : "gave_up"));
      void this.telemetry.finish("error", endCode);
      return;
    }
    const delayMs = Math.min(30_000, 1_000 * 2 ** Math.min(this.reconnectAttempts++, 5));
    // The native helper retains PF protection across core replacement. A
    // second blackhole core is neither needed nor accepted by the helper.
    this.scheduleTunnelRestore(delayMs);
  }

  private scheduleTunnelRestore(delayMs: number): void {
    setTimeout(() => {
      if (this.state.status !== "reconnecting" || !this.lastConfig) return;
      const progress = this.recordRecoveryAttempt("reconnect");
      progress?.reach("core", "core_start_failed");
      void this.startXray(this.lastConfig).then(() => {
        this.lockdownActive = false;
        this.reconnectAttempts = 0;
        this.patch({ status: "connected", statusDetail: this.uiText("Защищённое соединение восстановлено", "Secure connection restored.") });
        this.recordConnected();
      }).catch((error: unknown) => {
        progress?.fail(error);
        this.addLog(`Переподключение: ${messageOf(error)}`);
        this.handleXrayExit(null, false);
      });
    }, delayMs);
  }

  private handleTrafficStats(downloadBytes: number, uploadBytes: number): void {
    if (this.guestConnection.active) { this.patch({ downloadBytes, uploadBytes }); return; }
    const downloaded = downloadBytes >= this.lastRawDownload ? downloadBytes - this.lastRawDownload : downloadBytes;
    const uploaded = uploadBytes >= this.lastRawUpload ? uploadBytes - this.lastRawUpload : uploadBytes;
    this.trafficHistory.record(downloaded, uploaded);
    if (downloadBytes < this.lastRawDownload) this.trafficDownloadOffset += this.lastRawDownload;
    if (uploadBytes < this.lastRawUpload) this.trafficUploadOffset += this.lastRawUpload;
    this.lastRawDownload = downloadBytes;
    this.lastRawUpload = uploadBytes;
    const totalDownload = this.trafficDownloadOffset + downloadBytes;
    const totalUpload = this.trafficUploadOffset + uploadBytes;
    this.idleMeter.record(totalDownload + totalUpload, Date.now());
    // A tunnel that sends but hardly receives: the same check as after connecting.
    // Only an automatic connection acts on it, so only it is watched.
    if (this.state.status === "connected" && !this.systemAsleep && this.trafficCheckApplies()
      && this.freezeDetector.record(totalDownload, totalUpload, Date.now())) {
      this.addLog("Smart Auto: туннель отправляет, но почти не получает данные; проверяем трафик");
      this.launchTrafficCheck(0, true);
    }
    if (totalDownload !== this.state.downloadBytes || totalUpload !== this.state.uploadBytes) {
      this.patch({ downloadBytes: totalDownload, uploadBytes: totalUpload, trafficHistory: this.trafficHistory.history() });
    }
  }

  private async startXray(config: Record<string, unknown>): Promise<void> {
    this.assertTunnelProtocols(config);
    await this.xray.start(config, this.lastTuic, undefined, this.lastTrustTunnel, { verifyStartup: true });
    try {
      this.assertTunnelProtocols(config);
      await this.killSwitch.allowTunnel();
      this.assertTunnelProtocols(config);
    } catch (error) {
      await this.xray.stop();
      throw error;
    }
  }

  private startKillSwitchHealthMonitor(): void {
    if (this.killSwitchHealthTimer) return;
    this.killSwitchHealthTimer = setInterval(() => void this.verifyKillSwitchBoundary(), 2_000);
  }

  private stopKillSwitchHealthMonitor(): void {
    if (this.killSwitchHealthTimer) clearInterval(this.killSwitchHealthTimer);
    this.killSwitchHealthTimer = null;
  }

  private async verifyKillSwitchBoundary(): Promise<void> {
    if (this.guestConnection.active && !this.systemAsleep) void this.guestConnection.probe();
    if (this.killSwitchHealthCheckRunning || !this.killSwitchProtectionRequired() || !this.killSwitch.isActive()) return;
    this.killSwitchHealthCheckRunning = true;
    try {
      const restored = await this.killSwitch.ensureActive(() => this.killSwitchProtectionRequired());
      if (!restored) return;
      if (!this.killSwitchProtectionRequired()) {
        await this.killSwitch.disable();
        return;
      }
      if (this.xray.isRunning()) await this.killSwitch.allowTunnel();
      this.addLog("Kill Switch: системная защита восстановлена");
    } catch (error) {
      this.addLog(`Проверка Kill Switch: ${messageOf(error)}`);
    } finally {
      this.killSwitchHealthCheckRunning = false;
    }
  }

  private killSwitchProtectionRequired(): boolean {
    return this.killSwitchHealthTimer !== null
      && (this.guestConnection.active || this.state.settings.killSwitch)
      && ["connecting", "connected", "reconnecting", "error"].includes(this.state.status);
  }

  private async stopTunnelForReplacement(): Promise<void> {
    if (this.guestConnection.active) return;
    this.cancelRouteProbes();
    // Smart Auto's move keeps its own cause, so the session counts it as a failover.
    if (this.nextAttemptCause !== "failover") this.nextAttemptCause = "server_switch";
    this.patch({ status: "reconnecting", statusDetail: this.uiText("Применение изменений соединения…", "Applying connection changes…") });
    await this.xray.stop();
    this.lockdownActive = false;
  }

  private resetTrafficStats(): void {
    this.idleMeter.reset();
    this.trafficDownloadOffset = 0;
    this.trafficUploadOffset = 0;
    this.lastRawDownload = 0;
    this.lastRawUpload = 0;
  }

  private externalSelected: TunnelServer | null = null;
  private externalProfileFetchedAt = 0;

  private async selectExternalRoute(): Promise<boolean> {
    const profile = this.profile;
    if (!profile || !profile.externalPool?.servers.length) throw new Error(this.uiText("Нет сохранённого списка безлимитных серверов. Обновите подписку при доступном интернете.", "No unlimited servers are saved. Refresh the subscription when you are online."));
    if (profile.subscriptionExpiresAt && Date.parse(profile.subscriptionExpiresAt) <= Date.now()) throw new Error(this.uiText("Срок подписки истёк", "The subscription has expired."));
    const abort = new AbortController();
    this.routeProbeAbort?.abort(); this.routeProbeAbort = abort;
    const intent = this.connectionIntent;
    const saved = this.externalSelected?.id;
    const servers = [...profile.externalPool.servers].sort((a, b) => Number(b.id === saved) - Number(a.id === saved));
    this.patch({ status: "connecting", busy: true, statusDetail: this.uiText("Проверяем интернет через безлимитные серверы…", "Checking connectivity through unlimited servers…") });
    try {
      const winner = await findExternalServer({ servers, signal: abort.signal,
        progress: (externalPoolProgress) => { if (!abort.signal.aborted) this.patch({ externalPoolProgress }); },
        verify: async (server, signal) => {
          const session = await openRouteProbe(this.xray.executablePath(), {
            id: server.id, routeKey: server.id, tag: server.tag,
            config: this.routeProbeSource(server),
          }, signal);
          try { return await session.verifyData?.() === true; } finally { await session.close(); }
        },
      });
      if (abort.signal.aborted || intent !== this.connectionIntent || profile !== this.profile) return false;
      if (!winner) throw new Error(this.uiText("Проверили сохранённые серверы: ни один не передаёт трафик. Обновите список или повторите позже.", "None of the saved servers can carry traffic. Refresh the list or try again later."));
      this.externalSelected = winner;
      return true;
    } catch (error) {
      if (abort.signal.aborted) return false;
      this.patch({ status: "error", statusDetail: messageOf(error) });
      throw error;
    } finally {
      if (this.routeProbeAbort === abort) {
        this.routeProbeAbort = null;
        this.patch({ externalPoolProgress: null, busy: false,
          ...(abort.signal.aborted && !this.xray.isRunning() ? { status: "disconnected" as const, statusDetail: null } : {}) });
      }
    }
  }

  private selectedServer(): TunnelServer | null {
    if (this.state.selectedServerId === EXTERNAL_AUTO_ID) return this.externalSelected;
    return this.state.servers.find((item) => item.id === this.state.selectedServerId)
      ?? this.bestServer(this.state.servers)
      ?? null;
  }

  private maintenanceWindows() {
    return this.remoteStored?.config.maintenance ?? [];
  }

  /** Node load by server id for the list; a full node shows as full. */
  private serverLoad(now: number): Record<string, number> {
    const view = this.loadView(now);
    const marked: Record<string, number> = {};
    if (view.ageMs >= LOAD_FORGET_MS) return marked;
    for (const server of this.state.servers) {
      const value = nodeLoadForServer(view.full, server) !== null ? 1 : nodeLoadForServer(view.load, server);
      if (value !== null) marked[server.id] = value;
    }
    return marked;
  }

  /**
   * The newest load the app has: the live answer, or the configuration's
   * when that came later (an older website has no live endpoint).
   */
  private loadView(now: number): {
    load: Record<string, number>;
    ageMs: number;
    full: Record<string, number>;
    quality: Record<string, number>;
  } {
    const live = this.liveLoad;
    const config = this.remoteStored;
    const useLive = live !== null && (config === null || live.fetchedAt >= config.fetchedAt);
    const fetchedAt = useLive ? live.fetchedAt : config?.fetchedAt ?? 0;
    const fullFresh = live !== null && now - live.fetchedAt < LOAD_FORGET_MS;
    return {
      load: useLive ? live.load : config?.config.nodeLoad ?? {},
      ageMs: now - fetchedAt,
      full: Object.fromEntries((fullFresh ? live.full : []).map((id) => [id, 1])),
      quality: currentQuality(live, now),
    };
  }

  /**
   * Asks for the live load when the last answer is older than [maxAgeMs] and
   * waits [waitMs] at most: a slow answer serves the next choice.
   */
  private async refreshLiveLoad(maxAgeMs = LIVE_LOAD_MAX_AGE_MS, waitMs = 1_500): Promise<void> {
    if (this.liveLoad && Date.now() - this.liveLoad.fetchedAt < maxAgeMs) return;
    this.liveLoadRefresh ??= (async () => {
      const throughTunnel = this.tunnelActive();
      const answer = await this.liveLoadClient.fetch(this.liveLoad?.etag ?? null);
      if (!answer) return;
      const now = Date.now();
      this.liveLoad = mergeLiveLoad(this.liveLoad, answer, now, throughTunnel);
      this.trackFullServers(now);
      const load = this.serverLoad(now);
      if (JSON.stringify(load) !== JSON.stringify(this.state.serverLoad)) this.patch({ serverLoad: load });
    })().catch(() => {}).finally(() => {
      this.liveLoadRefresh = null;
    });
    await Promise.race([this.liveLoadRefresh, delay(waitMs)]);
  }

  /** Remembers since when each server's node has been full; a node with room again is forgotten. */
  private trackFullServers(now: number): void {
    const full = this.loadView(now).full;
    for (const server of this.state.servers) {
      if (nodeLoadForServer(full, server) === null) this.fullSince.delete(server.id);
      else if (!this.fullSince.has(server.id)) this.fullSince.set(server.id, now);
    }
  }

  /**
   * Stage 4, docs/app-platform.md "Smart Auto": an automatic connection on a
   * node that stayed full moves, but only while it is idle, so nothing the
   * user does is cut, and at most every half hour.
   */
  private async checkOverload(current: TunnelServer, now: number): Promise<void> {
    if (this.xray.serviceRoutes?.smartAutoActive) return;
    if (this.overloadMoving || !this.state.settings.automaticServer || isHomeRoadServer(current.name) || current.tuic) return;
    const since = this.fullSince.get(current.id) ?? null;
    if (since === null) return;
    // Confirm with fresh readings while the node is full.
    void this.refreshLiveLoad(FULL_NODE_RECHECK_MS, 0);
    const due = (bestScore: number | null) => overloadMoveDue({
      fullSince: this.fullSince.get(current.id) ?? null,
      loadAgeMs: now - (this.liveLoad?.fetchedAt ?? 0),
      idle: this.idleMeter.idle(now),
      lastMoveAt: this.lastOverloadMoveAt,
      currentScore: this.currentScore(current, now),
      bestScore,
      now,
    });
    // Everything but the comparison first: pings cost something.
    if (!due(0)) return;
    this.overloadMoving = true;
    try {
      await this.pingServers();
      const others = this.automaticCandidates(this.state.servers.filter((item) => item.id !== current.id));
      const best = this.rankServers(others)[0];
      const target = best ? others.find((item) => item.id === best.id) : undefined;
      if (!best || !target || this.fullSince.has(target.id) || !due(best.score)) return;
      if (this.systemAsleep || this.state.status !== "connected" || this.state.selectedServerId !== current.id) return;
      this.lastOverloadMoveAt = Date.now();
      this.addLog(`Smart Auto: сервер ${current.name} перегружен, переключение на ${target.name}`);
      this.nextAttemptCause = "server_switch";
      await this.selectServer(target.id);
      if (this.state.status === "connected") this.patch({ statusDetail: this.uiText(`Сервер «${current.name}» перегружен. Переключились на «${target.name}»`, `${current.name} is overloaded. Switched to ${target.name}.`) });
    } catch (error) {
      this.addLog(`Smart Auto: переключение с перегруженного сервера: ${messageOf(error)}`);
    } finally {
      this.overloadMoving = false;
    }
  }

  private currentScore(server: TunnelServer, now: number): number {
    const history = this.protocolHistory.current();
    const network = this.protocolHistory.networkKey();
    return smartScore(this.smartCandidate(server, this.loadView(now), now, history, network, this.serverRelayHosts()), currentAdvice(this.remoteStored, now));
  }

  /** Servers the list marks as under maintenance, with the end of the work. */
  private serverMaintenance(now: number): Record<string, number> {
    const marked: Record<string, number> = {};
    for (const server of this.state.servers) {
      const window = maintenanceFor(this.maintenanceWindows(), nodeIdForServer(server), now);
      if (window) marked[server.id] = window.endsAt;
    }
    return marked;
  }

  /**
   * Moves off a server before its maintenance starts: as soon as the connection
   * is idle, and two minutes before the start at the latest. docs/app-platform.md.
   */
  private async checkMaintenance(): Promise<void> {
    if (this.guestConnection.active) return;
    if (await this.enforceProtocolRestrictions()) return;
    const now = Date.now();
    const marked = this.serverMaintenance(now);
    if (JSON.stringify(marked) !== JSON.stringify(this.state.serverMaintenance)) this.patch({ serverMaintenance: marked });
    const load = this.serverLoad(now);
    if (JSON.stringify(load) !== JSON.stringify(this.state.serverLoad)) this.patch({ serverLoad: load });
    // A sleeping Mac looks idle: moves wait until it wakes.
    if (this.maintenanceMoving || this.state.busy || this.systemAsleep || this.state.status !== "connected" || !this.xray.isRunning()) return;
    const current = this.selectedServer();
    if (!current) return;
    const move = maintenanceMove(maintenanceFor(this.maintenanceWindows(), nodeIdForServer(current), now), now);
    if (this.xray.serviceRoutes?.smartAutoActive) {
      if (now >= this.nextConnectedLoadAt) {
        this.nextConnectedLoadAt = now + LIVE_LOAD_CONNECTED_EVERY_MS / 2 + Math.floor(Math.random() * 5_000);
        void this.refreshLiveLoad(0, 0);
      }
      return;
    }
    if (move === "stay") {
      if (this.state.settings.automaticServer) {
        // Spread polling across installs; the 15s maintenance tick bounds the
        // interval to 30s, within the agents' 45s sample freshness window.
        if (now >= this.nextConnectedLoadAt) {
          this.nextConnectedLoadAt = now + LIVE_LOAD_CONNECTED_EVERY_MS / 2 + Math.floor(Math.random() * 5_000);
          void this.refreshLiveLoad(0, 0);
        }
        await this.checkOverload(current, now);
      }
      return;
    }
    if (move === "when-idle" && !this.idleMeter.idle(now)) return;
    // The same country first, docs/app-platform.md "Server list".
    const others = this.state.servers.filter((item) => item.id !== current.id);
    const neighbours = countryServers(others, current.countryCode);
    const target = [neighbours, others]
      .map((pool) => this.bestServer(pool))
      .find((item) => item && !maintenanceFor(this.maintenanceWindows(), nodeIdForServer(item), now));
    if (!target) return;
    this.maintenanceMoving = true;
    try {
      this.addLog(`Обслуживание сервера ${current.name}: переключение на ${target.name}`);
      await this.selectServer(target.id);
      this.emit("notify", {
        title: this.noticeCopy.maintenance(current.name),
        body: this.noticeCopy.maintenanceDetail(target.name),
        tab: "home",
      });
    } catch (error) {
      this.addLog(`Переключение перед обслуживанием: ${messageOf(error)}`);
    } finally {
      this.maintenanceMoving = false;
    }
  }

  private trialContext(): SiteTrialContext | null {
    const token = this.accessToken, subscription = this.profile?.subscriptionId;
    if (!token || !subscription || this.guestConnection.active) return null;
    const generation = this.diagnosisGeneration, network = this.protocolHistory.networkKey();
    const sameSession = () => token === this.accessToken && !this.guestConnection.active;
    const current = () => sameSession() && generation === this.diagnosisGeneration &&
      this.profile?.subscriptionId === subscription && network === this.protocolHistory.networkKey();
    return {
      token, device: this.identity.deviceId(), locale: this.uiLocale(), sameSession, current,
      read: () => this.api.serviceRules(token),
      write: (change) => this.api.serviceRules(token, change),
      refresh: async () => {
        if (sameSession() && this.state.status === "connected" && this.xray.isRunning()) await this.applyServiceRoutes();
      },
      live: () => {
        const server = this.activeMainServer();
        if (!sameSession() || this.state.status !== "connected" || !this.xray.isRunning() || !server || this.state.busy
          || this.state.settings.splitTunnelMode !== "off" && this.state.settings.splitTunnelProcesses.length
          || this.state.hotSwitch?.phase === "preparing" || this.xray.serviceRoutes?.mainSelectionCertain === false
          || server.id.startsWith("external:") || isHomeRoadServer(server.name)) return null;
        return { policy: this.serviceProfileFor(server).serviceRoutes, status: this.xray.serviceRoutes?.snapshot,
          country: server.countryCode.toUpperCase() };
      },
      check: (site) => checkSite({ site }, publicIp, (url, init) => net.fetch(url, init)),
    };
  }

  async serviceTrial(action: SiteTrialAction, id: string): Promise<DiagnosisSummary> {
    const context = this.trialContext();
    if (!context || this.diagnosisPromise || this.lastDiagnosis?.summary.trial?.id !== id) {
      return repairResult("cancelled", this.uiLocale());
    }
    const generation = this.diagnosisGeneration;
    this.diagnosisPromise = this.routeTrial.execute(context, action, id).finally(() => { this.diagnosisPromise = null; });
    const result = await this.diagnosisPromise;
    if (generation === this.diagnosisGeneration && context.sameSession()) this.lastDiagnosis = { at: Date.now(), summary: result };
    return result;
  }

  private async runDiagnosis(site?: SiteRequest): Promise<DiagnosisSummary> {
    if (this.guestConnection.active || !this.accessToken) throw new Error(this.uiText("Войдите в аккаунт", "Sign in first"));
    const trial = this.trialContext();
    if (trial && !site) {
      const previous = await this.routeTrial.resume(trial);
      if (previous) return previous;
    }
    const token = this.accessToken, profile = this.profile, network = this.protocolHistory.networkKey();
    const vpn = vpnPhase(this.state.status);
    // Chromium's network stack follows the system's routing and proxy, as the user's apps do.
    const viaSystem = (url: string, init: RequestInit) => net.fetch(url, init);
    const online = net.isOnline();
    const [checks, captive, raw, selected] = await Promise.all([
      online ? checkServices(viaSystem) : Promise.resolve([]),
      online && vpn === "off" ? captivePortal(viaSystem, CAPTIVE_PROBE) : Promise.resolve(false),
      online ? this.remoteConfig.diagnose().catch(() => null) : Promise.resolve(null),
      site && online ? checkSite(site, publicIp, viaSystem) : null,
    ]);
    if (token !== this.accessToken || profile !== this.profile || network !== this.protocolHistory.networkKey()
      || vpn !== vpnPhase(this.state.status) || this.guestConnection.active) return repairResult("cancelled", this.uiLocale());
    const report = parseDiagnoseReport(raw);
    if (site && selected && !captive) {
      const result = serviceResult(site, selected, report, checks.some((item) => item.ok), this.uiLocale());
      result.route = routeExplanation(site, profile?.serviceRoutes, this.state.serviceRoutes, vpn === "connected",
        this.state.settings.splitTunnelMode !== "off", this.uiLocale());
      if (trial && site.site !== "custom" && vpn === "connected" && result.verdict === "SITE_FAILED" && checks.some((item) => item.ok)) {
        const offer = await this.routeTrial.propose(trial, site.site).catch(() => null);
        if (offer) result.trial = offer;
      }
      return result;
    }
    const server = this.activeMainServer() ?? this.selectedServer();
    const verdict = diagnosisVerdict({
      network: !online ? "none" : captive ? "captive" : "ok",
      cellular: false,
      vpn,
      serverCountry: server?.countryCode.toUpperCase() ?? null,
      serverNodeId: server ? nodeIdForServer(server) : null,
      protocol: server ? protocolOf(server) : null,
      failingServices: checks.filter((item) => !item.ok).map((item) => item.slug),
      anyServiceWorks: checks.some((item) => item.ok),
      report,
      now: Date.now(),
    });
    const summary = diagnosisSummary(verdict, { networkSettings: true, locale: this.uiLocale() });
    if (summary.action === "bestServer" && (site || vpn !== "connected")) {
      summary.action = "servers";
      summary.actionLabel = this.uiText("Выбрать сервер", "Choose a server");
    }
    if (summary.action === "connect" && accessView(this.state)) {
      summary.action = null;
      summary.actionLabel = null;
      summary.text = this.uiText("Проверьте доступ к подписке на главном экране.", "Check subscription access on the home screen.");
    }
    if (summary.action === "bestServer") {
      const currentId = this.activeMainServer()?.id;
      this.repairAllowed = () => token === this.accessToken && profile === this.profile
        && network === this.protocolHistory.networkKey() && currentId === this.activeMainServer()?.id;
    }
    this.addLog(`Диагностика: ${summary.verdict}`);
    return summary;
  }

  private async tryRepair(generation: number): Promise<DiagnosisSummary> {
    const locale = this.uiLocale();
    const routes = this.xray.serviceRoutes;
    const profile = this.profile, config = this.lastConfig, token = this.accessToken;
    const network = this.protocolHistory.networkKey(), intent = this.connectionIntent, selection = this.manualSelection;
    const automatic = this.state.settings.automaticServer;
    const ownsSession = () => this.connectionIntent === intent && this.manualSelection === selection
      && this.state.settings.automaticServer === automatic && this.state.status === "connected"
      && this.xray.isRunning() && this.xray.serviceRoutes === routes && this.lastConfig === config
      && this.accessToken === token && !this.guestConnection.active;
    const current = () => ownsSession() && this.profile === profile && generation === this.diagnosisGeneration
      && this.protocolHistory.networkKey() === network;
    if (!token || !profile || !routes?.mainSelectionCertain || !routes.mainServerId || this.state.busy
      || this.state.hotSwitch?.phase === "preparing" || !current()) return repairResult("none", locale);
    const target = this.bestServer(this.state.servers.filter((item) =>
      item.id !== routes.mainServerId && !isHomeRoadServer(item.name) && this.canManualHotSwitch(item.id)));
    if (!target) return repairResult("none", locale);
    this.repairTarget = target.id;
    try {
      return await tryAlternative({
        routes, id: target.id, current, locale, canRestoreAuto: () => automatic && ownsSession(),
        test: async () => {
          const checks = await checkServices((url, init) => net.fetch(url, init));
          return checks.some((item) => item.ok);
        },
      });
    } finally {
      this.repairTarget = null;
    }
  }

  private bestServer(servers: TunnelServer[], preferSni = false): TunnelServer | null {
    const eligible = this.automaticCandidates(servers);
    // Smart Auto: free, fast servers of protocols that carry traffic on this network.
    const best = this.rankServers(eligible, preferSni)[0];
    return eligible.find((item) => item.id === best?.id) ?? null;
  }

  /** Servers the automatic choice may take. */
  private automaticCandidates(servers: TunnelServer[]): TunnelServer[] {
    const disabled = this.disabledProtocols();
    servers = servers.filter((server) => !server.trustTunnel && server.id !== EXTERNAL_AUTO_ID && !disabled.has(protocolOf(server)));
    // A home exit («🏠») is only ever the user's own choice.
    const ordinary = servers.filter((item) => !isHomeRoadServer(item.name));
    const offered = ordinary.length ? ordinary : servers;
    // TUIC is an explicit per-server choice; automatic selection keeps Xray protocols.
    const xrayServers = offered.filter((item) => !item.tuic);
    const pool = xrayServers.length ? xrayServers : offered;
    const nonRussian = pool.filter((item) => item.countryCode.toUpperCase() !== "RU");
    // Servers going into maintenance are left out while others remain.
    return avoidMaintenance(nonRussian.length ? nonRussian : pool, this.maintenanceWindows(), nodeIdForServer, Date.now());
  }

  /** Best first, docs/app-platform.md "Smart Auto". */
  private rankServers(servers: readonly TunnelServer[], preferSni = false): RankedServer[] {
    const now = Date.now();
    const view = this.loadView(now);
    const history = this.protocolHistory.current();
    const network = this.protocolHistory.networkKey();
    const relays = this.serverRelayHosts();
    const disabled = this.disabledProtocols();
    const preferred = preferSni ? currentSniTransportHints(this.remoteStored, now).preferredSniHosts : [];
    const candidates = servers.filter((server) => !disabled.has(protocolOf(server))).map((server) => {
      const candidate = this.smartCandidate(server, view, now, history, network, relays);
      if (!candidate.full && !candidate.routeDegraded && candidate.verdict !== "blocked" && !server.tuic && !server.trustTunnel
        && transportSniMatches(server.outbound, preferred)) candidate.preferredSni = true;
      return candidate;
    });
    return rankSmart(candidates, currentAdvice(this.remoteStored, now), spreadSeed(this.protocolHistory.localSalt(), now), now);
  }

  private cancelRouteProbes(): void {
    this.connectionIntent++;
    this.routeProbeAbort?.abort();
  }

  private invalidateRouteMeasurements(): void {
    if (this.routeProbeAbort || this.state.status === "connecting") this.cancelRouteProbes();
    this.routeMeasurements = {}; this.routeMeasurementKeys = {}; this.routeMeasurementNetwork = null;
  }

  private routeProbeSource(server: TunnelServer): { config: Record<string, unknown>; tag: string } {
    const profile = { ...this.serviceProfileFor(server) }; delete profile.serviceRoutes;
    const config = this.buildAllowedTunnelConfig(profile, server, { ...this.state.settings, automaticServer: false });
    const tag = compiledServiceRoutes(config)?.automatic?.candidates.find((item) => item.id === server.id)?.tag ?? server.tag;
    return { config, tag };
  }

  private smartAutoLiveChanged(update: LiveAutoUpdate): void {
    if (!this.xray.serviceRoutes?.automaticAvailable || !this.xray.isRunning()) return;
    const server = this.state.servers.find((candidate) => candidate.id === update.currentId);
    if (!server) return;
    this.routeMeasurementNetwork = this.protocolHistory.networkKey();
    const installedFragmentHosts = this.lastConfig ? this.tunnelFragmentHosts.get(this.lastConfig) ?? [] : [];
    for (const [id, measurement] of Object.entries(update.measurements)) {
      const candidate = this.state.servers.find((item) => item.id === id);
      if (!candidate) continue;
      this.routeMeasurements[id] = measurement; this.routeMeasurementKeys[id] = this.routeMeasurementKey(candidate, installedFragmentHosts);
    }
    rememberAutomaticMain(this.lastConfig, server.id, this.state.settings.automaticServer);
    const changed = update.switched && this.state.selectedServerId !== server.id;
    if (changed) {
      this.state.selectedServerId = server.id;
      if (this.repairTarget !== server.id) void this.secureStore.put("selected_server", Buffer.from(server.id)).catch(() => {});
      this.addLog(`Smart Auto: новые соединения направлены через ${server.name}`);
    }
    this.patch({ serverLatencies: this.displayedRouteLatencies(this.endpointLatencies),
      ...(this.state.status === "connected" ? { statusDetail: this.serviceConnectionDetail(server) } : {}) });
  }

  private routeResource(server: TunnelServer, now: number) {
    const endpoint = serverSyncEndpoint(server);
    return currentRouteResource(this.liveLoad, endpoint ? [
      endpoint.port === null ? null : nodeIdForEndpoint(endpoint.host, endpoint.port), nodeIdForHost(endpoint.host),
    ] : [], now);
  }

  private routeMeasurementKey(server: TunnelServer, fragmentHosts = currentSniTransportHints(this.remoteStored).fragmentSniHosts): string {
    const resource = this.routeResource(server, Date.now());
    const settings = this.state.settings;
    return createHash("sha256").update(JSON.stringify([resource?.id ?? null, this.profile?.profileId, this.profile?.subscriptionId,
      protocolOf(server), server.outbound, settings.antiDpiEnabled, settings.antiDpiPackets, settings.antiDpiLength,
      settings.antiDpiInterval, settings.useDoh, settings.dnsServer,
      !server.tuic && !server.trustTunnel && usesRemoteTlsFragment(server.outbound, fragmentHosts, settings.antiDpiEnabled),
    ])).digest("hex");
  }

  private measuredRoute(server: TunnelServer, now: number): RouteMeasurement | undefined {
    if (this.routeMeasurementNetwork !== this.protocolHistory.networkKey()
      || this.routeMeasurementKeys[server.id] !== this.routeMeasurementKey(server)) return undefined;
    const measurement = this.routeMeasurements[server.id];
    return measuredRouteUsable(measurement, now) ? measurement : undefined;
  }

  private adoptPingProfile(profile: PreparedTunnelProfile | null): void {
    this.pingPromise = null;
    this.endpointLatencies = profile && this.endpointNetwork === this.protocolHistory.networkKey()
      ? retainedEndpointPings(this.profile, profile, this.endpointLatencies) : {};
    if (!Object.keys(this.endpointLatencies).length) this.latenciesMeasuredAt = 0;
    if (profile?.subscriptionId !== this.profile?.subscriptionId) this.tunnelPings.clear();
    if (profile && profile.subscriptionId !== this.profile?.subscriptionId) this.invalidateRouteMeasurements();
  }

  private displayedRouteLatencies(endpointLatencies: Record<string, number | null>, servers = this.state.servers): Record<string, number | null> {
    const displayed = { ...endpointLatencies };
    for (const server of servers) {
      const route = this.measuredRoute(server, Date.now());
      if (route?.medianMs !== null && route?.medianMs !== undefined) displayed[server.id] = Math.round(route.medianMs);
    }
    return displayed;
  }

  /** Unprivileged sidecars run only before our TUN/firewall exists. They never
   * interrupt a running flow or report the current TUN's local accept as RTT. */
  private async refreshRouteMeasurements(): Promise<boolean> {
    if (!this.profile || this.xray.isRunning()) return true;
    const network = this.protocolHistory.networkKey();
    const servers = this.automaticCandidates(this.state.servers).filter((server) => !server.tuic && serverSyncEndpoint(server)?.port != null);
    if (!servers.length) return true;
    if (network !== null && servers.every((server) => this.measuredRoute(server, Date.now()))) return true;
    this.routeProbeAbort?.abort();
    const abort = new AbortController(); this.routeProbeAbort = abort;
    const snapshot = [...this.state.servers];
    const profile = this.profile, token = this.accessToken, intent = this.connectionIntent;
    const keys: Record<string, string> = {};
    const candidates: RouteProbeCandidate[] = [];
    for (const server of servers) {
      const resource = this.routeResource(server, Date.now());
      const endpoint = serverSyncEndpoint(server)!;
      keys[server.id] = this.routeMeasurementKey(server);
      try {
        candidates.push({ id: server.id, routeKey: keys[server.id]!, ...this.routeProbeSource(server),
          resolveEndpointsLocally: true,
          path: resource?.path ?? [nodeIdForHost(endpoint.host)!],
          ...(resource?.path.at(-1) ? { exitId: resource.path.at(-1)! } : {}),
        });
      } catch { /* Unsupported candidates keep the established protocol fallback. */ }
    }
    this.patch({ status: "connecting", statusDetail: this.uiText("Smart Auto: проверяем маршруты…", "Smart Auto is checking routes…"), busy: true, smartAutoProbing: true });
    try {
      const measurements = await measureRouteCandidates({ executable: this.xray.executablePath(), candidates, signal: abort.signal });
      if (abort.signal.aborted || this.xray.isRunning() || !sameServers(snapshot, this.state.servers)
        || network !== this.protocolHistory.networkKey() || profile !== this.profile || token !== this.accessToken || intent !== this.connectionIntent) return false;
      this.routeMeasurements = measurements; this.routeMeasurementKeys = keys; this.routeMeasurementNetwork = network;
      this.patch({ serverLatencies: this.displayedRouteLatencies(this.endpointLatencies) });
      return true;
    } catch {
      return !abort.signal.aborted;
    } finally {
      if (this.routeProbeAbort === abort) {
        this.routeProbeAbort = null;
        this.patch({ smartAutoProbing: false });
        if ((abort.signal.aborted || network !== this.protocolHistory.networkKey() || !sameServers(snapshot, this.state.servers))
          && !this.xray.isRunning() && this.state.status === "connecting") {
          this.patch({ status: "disconnected", statusDetail: null, busy: false });
        }
      }
    }
  }

  /** Relay entries among the account's servers, see [relayHosts]. */
  private serverRelayHosts(): Set<string> {
    return relayHosts(this.state.servers.map((server) => ({
      host: extractServerEndpoint(server.outbound)?.host ?? null,
      countryCode: server.countryCode,
    })));
  }

  private smartCandidate(
    server: TunnelServer,
    view: ReturnType<AppController["loadView"]>,
    now: number,
    history: ProtocolHistory,
    network: string | null,
    relays: ReadonlySet<string>,
  ): SmartCandidate {
    const protocol = protocolOf(server);
    const nodeId = nodeIdForServer(server);
    const resource = this.routeResource(server, now);
    const route = this.measuredRoute(server, now);
    return {
      id: server.id,
      protocol,
      latencyMs: rankingLatency(Object.hasOwn(this.endpointLatencies, server.id)
        ? this.endpointLatencies[server.id] ?? null : this.state.serverLatencies[server.id] ?? null,
        relays.has(extractServerEndpoint(server.outbound)?.host.toLowerCase() ?? "")),
      silenceMeansDown: silenceMeansDown(server.outbound),
      load: resource ? resource.resourceLoad : agedLoad(nodeLoadForServer(view.load, server), view.ageMs),
      verdict: verdictOf(history, network, protocol, now),
      quality: nodeId ? view.quality[nodeId] ?? null : null,
      full: resource ? resource.state === "overloaded" : nodeLoadForServer(view.full, server) !== null,
      ...(route ? { route } : {}),
      resourceHeadroom: resource?.resourceHeadroom ?? null,
      routeDegraded: resource?.state === "degraded",
    };
  }

  /** Smart Auto's choice while no tunnel runs: the selection follows the best server. */
  private async followBestServer(servers: TunnelServer[], preferSni = false): Promise<void> {
    if (!this.state.settings.automaticServer || this.xray.isRunning()) return;
    const best = this.bestServer(servers, preferSni);
    if (!best || best.id === this.state.selectedServerId) return;
    this.state.selectedServerId = best.id;
    await this.secureStore.put("selected_server", Buffer.from(best.id));
    this.emitChanged();
  }

  /** After an automatic connection: does the tunnel carry a real download? */
  private startTrafficCheck(delayMs = TRAFFIC_CHECK_DELAY_MS): void {
    this.freezeDetector.reset();
    this.trafficCheck = null;
    this.launchTrafficCheck(delayMs);
  }

  /** Whether Smart Auto checks this connection's traffic: an automatic one, not a home road or service routes. */
  private trafficCheckApplies(): boolean {
    const server = this.selectedServer();
    return (!this.xray.serviceRoutes?.active || this.xray.serviceRoutes.smartAutoActive) && this.state.settings.automaticServer && !!server && !isHomeRoadServer(server.name);
  }

  /**
   * [alarm]: the freeze detector asked, so the user's own uploads may be what
   * it saw; a failed check is repeated once before the connection moves.
   */
  private launchTrafficCheck(delayMs: number, alarm = false): void {
    if (this.xray.serviceRoutes?.smartAutoActive) { void this.xray.serviceRoutes.refreshAutomatic(true); return; }
    const server = this.selectedServer();
    if (!server || !this.trafficCheckApplies() || this.trafficCheck || this.systemAsleep) return;
    const current = (): boolean => this.xray.isRunning() && !this.systemAsleep
      && this.state.status === "connected" && this.state.selectedServerId === server.id;
    const check = Symbol("traffic-check");
    this.trafficCheck = check;
    void (async () => {
      await delay(delayMs);
      if (!current()) return;
      let elapsed = await measureTraffic(current);
      if (elapsed === null && alarm) {
        await delay(TRAFFIC_RECHECK_MS);
        if (!current()) return;
        elapsed = await measureTraffic(current);
      }
      if (!current()) return;
      const network = this.protocolHistory.networkKey();
      const protocol = protocolOf(server);
      const checkedNode = nodeIdForServer(server);
      if (elapsed !== null) {
        const took = elapsed;
        if (checkedNode) this.telemetry.record((session) => session.trafficCheck(checkedNode, took, true));
        if (alarm) this.freezeDetector.checkPassed();
        this.smartLadder.reset();
        if (network) await this.protocolHistory.update((history) => recordSuccess(history, network, protocol, Date.now(), server.id));
        return;
      }
      // No handshake either: the tunnel is down, which the health check handles.
      // A handshake without a download is a throttled protocol.
      if (!await isTunnelHealthy() || !current()) return;
      if (checkedNode) this.telemetry.record((session) => session.trafficCheck(checkedNode, FAILED_TRAFFIC_CHECK_MS, false));
      if (network) {
        const node = nodeIdForServer(server) ?? server.id;
        await this.protocolHistory.update((history) => recordFailure(history, network, protocol, node, Date.now(), server.id));
      }
      this.addLog(`Smart Auto: ${protocolLabel(protocol)} не передаёт трафик через ${server.name}`);
      // The next server gets its own check once it connects.
      if (this.trafficCheck === check) this.trafficCheck = null;
      await this.climbProtocolLadder(server, protocol);
    })().catch((error: unknown) => this.addLog(`Smart Auto: ${messageOf(error)}`))
      .finally(() => { if (this.trafficCheck === check) this.trafficCheck = null; });
  }

  /**
   * The next rung: the best server of a protocol not tried yet, a few moves at
   * most. A rung that does not connect is remembered as failing on this
   * network, and the VPN connects again instead of staying off.
   */
  private async climbProtocolLadder(failed: TunnelServer, protocol: string): Promise<void> {
    if (this.xray.serviceRoutes?.smartAutoActive) { await this.xray.serviceRoutes.refreshAutomatic(); return; }
    if (this.systemAsleep) return;
    this.smartLadder.tried(failed.id, protocol);
    if (this.smartLadder.exhausted()) {
      this.addLog("Smart Auto: проверены несколько протоколов, остаёмся на текущем сервере");
      return;
    }
    const candidates = this.automaticCandidates(this.state.servers);
    const next = nextRung(this.rankServers(candidates), this.smartLadder.triedProtocols(), this.smartLadder.triedIds());
    if (!next || next.id === failed.id) return;
    const target = this.state.servers.find((item) => item.id === next.id);
    if (!target) return;
    this.smartLadder.climbed();
    this.nextAttemptCause = "failover";
    this.climbingLadder = true;
    try {
      await this.selectServer(next.id);
    } catch (error) {
      this.smartLadder.tried(next.id, next.protocol);
      const network = this.protocolHistory.networkKey();
      if (network) {
        const node = nodeIdForServer(target) ?? target.id;
        await this.protocolHistory.update((history) => recordFailure(history, network, next.protocol, node, Date.now(), target.id));
      }
      this.addLog(`Smart Auto: ${target.name} не подключился (${messageOf(error)}); переподключение`);
      await this.reconnectAfterFailedRung(failed.id);
      return;
    } finally {
      this.climbingLadder = false;
    }
    if (next.protocol !== protocol && this.state.status === "connected" && this.state.selectedServerId === next.id) {
      const notice = `${protocolLabel(protocol)} не работает в этой сети. Переключились на ${protocolLabel(next.protocol)}`;
      this.addLog(`Smart Auto: ${notice}`);
      this.patch({ statusDetail: notice });
    }
  }

  /**
   * After a rung failed: the server Smart Auto left, or in automatic mode the
   * best one now that the failed rung counts against its protocol.
   */
  private async reconnectAfterFailedRung(serverId: string): Promise<void> {
    if (this.state.status !== "error" || this.xray.isRunning() || this.systemAsleep) return;
    if (!this.state.servers.some((item) => item.id === serverId)) return;
    this.climbingLadder = true;
    try {
      await this.selectServer(serverId);
      await this.connect("unknown");
    } catch (error) {
      this.addLog(`Smart Auto: ${messageOf(error)}`);
    } finally {
      this.climbingLadder = false;
    }
  }

  private requireToken(): string {
    if (!this.accessToken) throw new Error(this.uiText("Войдите в Levik Account", "Sign in to Levik Account."));
    return this.accessToken;
  }

  private async withSession<Result>(operation: (accessToken: string) => Promise<Result>): Promise<Result> {
    const token = this.requireToken();
    try {
      return await operation(token);
    } catch (error) {
      if (isAuthenticationRejected(error) && this.accessToken === token) {
        try {
          await this.stopConnection("error", "auth_deadline");
        } catch (cleanupError) {
          this.addLog(`Завершение истёкшей сессии: ${messageOf(cleanupError)}`);
        }
        if (this.accessToken === token) await this.clearLocalSession(this.uiText("Сессия истекла. Войдите снова.", "Your session expired. Sign in again."));
      }
      throw error;
    }
  }

  /** Records an attempt; the returned progress names the step that failed. */
  private recordAttempt(server: TunnelServer, cause: AttemptCause): AttemptProgress {
    this.telemetry.record((session) => session.attempt(server.name, protocolOf(server), cause));
    let stage: AttemptStage = "tun";
    let code = "helper_failed";
    return {
      get code() { return code; },
      reach: (nextStage, nextCode) => { stage = nextStage; code = nextCode; },
      fail: (error) => {
        // The helper names the failed step more precisely than the app's progress.
        const failure = error instanceof Error ? helperStartFailure(error.message) : null;
        if (failure) [stage, code] = failure;
        this.telemetry.record((session) => session.attemptFailed(stage, code));
      },
    };
  }

  /** The app restarts the same server; macOS has no automatic failover. */
  private recordRecoveryAttempt(cause: AttemptCause): AttemptProgress | null {
    const server = this.selectedServer();
    this.telemetry.record((session) => session.recovery("reconnect_same"));
    return server ? this.recordAttempt(server, cause) : null;
  }

  private recordConnected(): void {
    void this.pingInstalledRoutes();
    void this.xray.serviceRoutes?.setAutomaticEnabled?.(this.state.settings.automaticServer).catch(() => {});
    this.lastWorkingServerId = this.state.selectedServerId;
    this.telemetry.record((session) => session.connected());
    // Reports leave through the working tunnel, after it has settled.
    this.telemetry.flushSoon();
    // A new network or server may not carry what worked before.
    this.startTrafficCheck();
    void this.applyServiceRoutes().catch(() => {});
  }

  private addLog(line: string): void {
    const cleaned = line.replace(/[\r\n]/g, " ").slice(0, 1_000);
    this.diskLog?.write(cleaned);
    this.state.logs = [`${new Date().toLocaleTimeString("ru-RU")}  ${cleaned}`, ...this.state.logs].slice(0, 200);
    this.emitChanged();
  }

  private patch(patch: Partial<AppSnapshot>): void {
    if (this.guestConnection.active && !("guest" in patch)) {
      const { status: _status, statusDetail: _detail, busy: _busy, sessionStartedAt: _started, ...other } = patch;
      patch = other;
    }
    if (patch.status && patch.status !== "connected") patch.hotSwitch = null;
    const statusChanged = patch.status !== undefined && patch.status !== this.state.status;
    if (statusChanged && patch.status !== "connected") this.tunnelPings.clear();
    if (patch.status && statusChanged && !this.guestConnection.active) {
      const detail = patch.statusDetail ?? null;
      this.diskLog?.write(`Состояние: ${patch.status}${detail ? ` — ${detail}` : ""}`);
    }
    this.state = { ...this.state, ...patch };
    this.emitChanged();
    if (statusChanged) this.reportPresenceSoon();
  }

  private emitChanged(): void {
    this.emit("changed", this.snapshot());
  }

  private applyLoginItemSettings(): void {
    if (process.platform === "darwin") {
      app.setLoginItemSettings({ openAtLogin: this.state.settings.launchAtLogin });
    }
  }
}

/** A refreshed profile can retain a server ID while changing its credentials. */

interface AttemptProgress {
  readonly code: string;
  reach(stage: AttemptStage, code: string): void;
  fail(error: unknown): void;
}

// Development runs are the developer's tests, not users' connections.
function telemetryAllowed(settings: AppSettings): boolean {
  return app.isPackaged && settings.connectionTelemetry && settings.telemetryNoticeShown;
}

function sessionSettings(settings: AppSettings): SessionSettings {
  return {
    killSwitch: settings.killSwitch,
    autoRecovery: settings.autoReconnect,
    splitTunnel: settings.splitTunnelMode !== "off" || settings.routingMode !== "global",
  };
}

/** Electron reports the product version ("15.1.0"), not the Darwin kernel's. */
/** A diagnosis older than this says little about the problem in the report. */
const DIAGNOSIS_REPORT_MS = 30 * 60_000;
/** The check macOS itself uses to find a sign-in page. */
const CAPTIVE_PROBE = { url: "http://captive.apple.com/hotspot-detect.html", expect: "Success" };

function macosVersion(): string {
  return typeof process.getSystemVersion === "function" ? process.getSystemVersion() : `Darwin ${release()}`;
}

function macosMajorVersion(): string {
  const version = typeof process.getSystemVersion === "function" ? process.getSystemVersion() : "";
  const major = /^(\d{1,3})\./.exec(version)?.[1];
  return major ?? "unknown";
}

function serializeSettings(settings: AppSettings): AppSettings & { settingsSchemaVersion: number } {
  return { ...settings, settingsSchemaVersion: SETTINGS_SCHEMA_VERSION };
}

function mapAccount(response: MobileAccountResponse): AccountSummary {
  return {
    userLabel: response.user.userLabel,
    trialEligible: response.trial?.eligible === true,
    subscriptions: response.subscriptions.map((item) => ({
      uuid: item.uuid,
      ...personalFields(item.personalIp),
      title: item.title,
      status: item.status,
      expireAt: item.expireAt ?? null,
      traffic: item.traffic,
      ...(item.tariffId !== undefined && { tariffId: item.tariffId }),
      ...(item.lteStatus !== undefined && { lteStatus: item.lteStatus }),
      ...(item.devicesAvailable !== undefined && { devicesAvailable: item.devicesAvailable }),
      devices: item.devices,
      shield: { supported: Boolean(item.shield?.supported), enabled: Boolean(item.shield?.enabled) },
      actions: { renew: Boolean(item.actions?.renew), revokeDevice: Boolean(item.actions?.revokeDevice) },
    })),
  };
}

function validateSettings(value: AppSettings): AppSettings {
  if (!(["global", "bypassRu", "blockedOnly"] as const).includes(value.routingMode)) throw new Error("Некорректный режим маршрутизации");
  if (!(["system", "dark", "light", "amoled"] as const).includes(value.theme)) throw new Error("Некорректная тема");
  if (typeof value.dnsServer !== "string" || isIP(value.dnsServer) !== 4) throw new Error("Некорректный DNS-сервер");
  return {
    language: value.language === "en" || value.language === "ru" ? value.language : "auto",
    updateChannel: value.updateChannel === "beta" ? "beta" : "stable",
    advancedMode: value.advancedMode === true,
    routingMode: value.routingMode,
    automaticServer: Boolean(value.automaticServer),
    autoReconnect: Boolean(value.autoReconnect),
    killSwitch: Boolean(value.killSwitch),
    useDoh: Boolean(value.useDoh),
    autoInstallUpdates: value.autoInstallUpdates === true,
    dnsServer: value.dnsServer,
    theme: value.theme,
    launchAtLogin: Boolean(value.launchAtLogin),
    autoConnectOnLaunch: Boolean(value.autoConnectOnLaunch),
    closeToTray: Boolean(value.closeToTray),
    showTrayIcon: Boolean(value.showTrayIcon),
    preventDnsLeaks: Boolean(value.preventDnsLeaks),
    favoriteServerIds: [...new Set(value.favoriteServerIds.filter((id) => /^[a-f0-9]{64}$/.test(id)))].slice(0, 200),
    favoriteNodes: typeof value.favoriteNodes === "string" && isCanonicalNodeList(value.favoriteNodes) ? value.favoriteNodes : null,
    antiDpiEnabled: Boolean(value.antiDpiEnabled),
    antiDpiPackets: validateAntiDpi(value.antiDpiPackets, "tlshello"),
    antiDpiLength: validateAntiDpi(value.antiDpiLength, "100-200"),
    antiDpiInterval: validateAntiDpi(value.antiDpiInterval, "10-20"),
    splitTunnelMode: (["off", "bypass", "only"] as const).includes(value.splitTunnelMode) ? value.splitTunnelMode : "off",
    splitTunnelProcesses: [...new Set(value.splitTunnelProcesses.flatMap((name) => {
      const normalized = normalizeSplitTunnelProcess(name);
      return normalized ? [normalized] : [];
    }))].slice(0, 200),
    connectionTelemetry: Boolean(value.connectionTelemetry),
    telemetryNoticeShown: Boolean(value.telemetryNoticeShown),
    syncSettings: Boolean(value.syncSettings),
    // Settings saved before this field existed mean "on".
    sharePresence: value.sharePresence !== false,
    sleepAtHome: value.sleepAtHome !== false,
  };
}

function affectsTunnel(before: AppSettings, after: AppSettings): boolean {
  return before.routingMode !== after.routingMode || before.killSwitch !== after.killSwitch || before.useDoh !== after.useDoh || before.dnsServer !== after.dnsServer || before.preventDnsLeaks !== after.preventDnsLeaks || before.antiDpiEnabled !== after.antiDpiEnabled || before.antiDpiPackets !== after.antiDpiPackets || before.antiDpiLength !== after.antiDpiLength || before.antiDpiInterval !== after.antiDpiInterval || before.splitTunnelMode !== after.splitTunnelMode || before.splitTunnelProcesses.join("\0") !== after.splitTunnelProcesses.join("\0");
}

function normalizeSplitTunnelProcess(value: string): string | null {
  return typeof value === "string" ? normalizeApplicationRule(value) : null;
}

function hasMeasuredLatency(latencies: Record<string, number | null>): boolean {
  return Object.values(latencies).some((latency) => latency !== null);
}

function sameServers(left: TunnelServer[], right: TunnelServer[]): boolean {
  return left.length === right.length && left.every((server, index) => server.id === right[index]?.id);
}

function validateAntiDpi(value: string, fallback: string): string {
  return /^[A-Za-z0-9,-]{1,32}$/.test(value) ? value : fallback;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Неизвестная ошибка";
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
