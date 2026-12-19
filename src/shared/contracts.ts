import type { PersonalIp, PersonalMethod, PersonalOrder } from "../desktop-core/shared/personalIp";
import type { SiteRequest, SiteTrialAction, SiteTrialView } from "../desktop-core/shared/serviceCheck";
import type { AccessCheck } from "../desktop-core/shared/access";
import type { HotSwitchSnapshot } from "../desktop-core/shared/hotSwitch";
import { DESKTOP_IPC } from "../desktop-core/shared/ipc";
import type { DailyTraffic } from "../desktop-core/shared/contracts";
import type { DesktopUpdateChannel } from "../desktop-core/shared/contracts";
import type { DesktopLanguage, DesktopLocale } from "../desktop-core/shared/locale";
import type { GuestSnapshot } from "./sharing";
import type { ServiceRouteStatus } from "./serviceRoutes";
import type { DropAnswer, DropControl, DropSnapshot } from "./drop";
import type { RemoteCommand, RemoteSnapshot } from "./remote";

export type AppTab = "home" | "servers" | "stats" | "profile";
export type ConnectionStatus = "disconnected" | "connecting" | "connected" | "reconnecting" | "disconnecting" | "error";
export type RoutingMode = "global" | "bypassRu" | "blockedOnly";
export type ThemeMode = "system" | "dark" | "light" | "amoled";
export type SplitTunnelMode = "off" | "bypass" | "only";
export type UpdateStatus = "idle" | "checking" | "available" | "downloading" | "downloaded" | "installing" | "upToDate" | "error";

/** A message from Levik VPN shown in every app, docs/app-platform.md. */
export interface AppAnnouncement {
  id: string;
  level: "info" | "warning" | "critical";
  title: string;
  body: string;
  /** Only Levik website or Telegram links; others are dropped. */
  linkUrl: string | null;
  notify: boolean;
  startsAt: number;
  endsAt: number;
}

/** Pages of the website's personal cabinet the app can open signed in. */
export type CabinetTarget =
  | "/dashboard"
  | "/dashboard/subscriptions"
  | "/dashboard/plans"
  | "/dashboard/orders"
  | "/dashboard/devices"
  | "/dashboard/support"
  | "/dashboard/account-security"
  | "/dashboard/rules"
  | "/dashboard/family"
  | "/dashboard/notifications"
  | "/dashboard/road";

/** «Дорога домой»: how the people this computer lets in go out to the internet. */
export type RoadMode = "direct" | "vpn";
export type RoadExitStatus = "off" | "starting" | "online" | "offline" | "error";

/** This computer as a home exit, docs/app-platform.md "Home road". */
export interface HomeRoadSnapshot {
  /** The website offers the road (the relay is installed). */
  available: boolean;
  enabled: boolean;
  name: string | null;
  mode: RoadMode | null;
  lanAccess: boolean;
  status: RoadExitStatus;
  detail: string | null;
}

export interface MacApplication {
  name: string;
  path: string | null;
}

export interface DeviceItem {
  id: string;
  label: string;
}

export interface SubscriptionSummary {
  personalIp?: PersonalIp;
  tariffId?: string;
  lteStatus?: string;
  devicesAvailable?: boolean;
  uuid: string;
  title: string;
  status: string;
  expireAt: string | null;
  traffic: { usedBytes: number; limitBytes: number };
  devices: { used: number; limit: number; items: DeviceItem[] };
  shield: { supported: boolean; enabled: boolean };
  actions: { renew: boolean; revokeDevice: boolean };
}

export interface AccountSummary {
  trialEligible?: boolean;
  userLabel: string;
  subscriptions: SubscriptionSummary[];
}

/** TUIC v5 endpoint. Xray has no TUIC support; a bundled sing-box carries it. */
export interface TuicEndpoint {
  address: string;
  port: number;
  uuid: string;
  password: string;
  serverName: string;
  alpn: string[];
  congestionControl: "bbr" | "cubic" | "new_reno";
  udpRelayMode: "native" | "quic";
  /** PEM trust anchor pinned by the Levik profile; system roots are never used. */
  caCertificatePem: string;
}

export interface TrustTunnelEndpoint {
  address: string;
  port: number;
  username: string;
  password: string;
  serverName: string;
  quic: boolean;
}

export interface TunnelServer {
  id: string;
  tag: string;
  name: string;
  countryCode: string;
  outbound: Record<string, unknown>;
  trustTunnel?: TrustTunnelEndpoint;
  groupWithVless?: { host: string; port: number };
  tuic?: TuicEndpoint;
}

export interface AppSettings {
  language?: DesktopLanguage;
  updateChannel?: DesktopUpdateChannel;
  advancedMode?: boolean;
  routingMode: RoutingMode;
  automaticServer: boolean;
  autoReconnect: boolean;
  killSwitch: boolean;
  useDoh: boolean;
  autoInstallUpdates?: boolean;
  dnsServer: string;
  theme: ThemeMode;
  launchAtLogin: boolean;
  autoConnectOnLaunch: boolean;
  closeToTray: boolean;
  showTrayIcon: boolean;
  preventDnsLeaks: boolean;
  favoriteServerIds: string[];
  /** The account's favourite node list as last reconciled; null before the first reconcile. */
  favoriteNodes: string | null;
  antiDpiEnabled: boolean;
  antiDpiPackets: string;
  antiDpiLength: string;
  antiDpiInterval: string;
  splitTunnelMode: SplitTunnelMode;
  splitTunnelProcesses: string[];
  /** Anonymous connection quality reports, docs/connection-telemetry.md. */
  connectionTelemetry: boolean;
  telemetryNoticeShown: boolean;
  /** Share routing, protection and Anti-DPI settings with the user's other apps. */
  syncSettings: boolean;
  /** Show this computer as online on the devices page and in the user's other apps. */
  sharePresence: boolean;
  /** Levik Home: disconnect at home while the router's VPN protects the network. */
  sleepAtHome: boolean;
}

export interface AppSnapshot extends HotSwitchSnapshot {
  guest?: GuestSnapshot | null;
  serviceRoutes?: ServiceRouteStatus | null;
  serviceRouteNotice?: string | null;
  serviceRouteDetails?: Array<{ label: string; state: "active" | "fallback" | "blocked" | "unavailable"; exitName: string }>;
  appVersion: string;
  tab: AppTab;
  status: ConnectionStatus;
  statusDetail: string | null;
  externalPoolProgress?: import("./externalPool").ExternalPoolProgress | null;
  sessionAvailable: boolean;
  account: AccountSummary | null;
  accessCheck?: AccessCheck;
  servers: TunnelServer[];
  serverLatencies: Record<string, number | null>;
  /** Independent preflight can be cancelled before the privileged tunnel starts. */
  smartAutoProbing?: boolean;
  /** Servers going into maintenance: server id → end of the work (ms since epoch). */
  serverMaintenance: Record<string, number>;
  /** How busy each server is, 0..1, by server id; empty when the website did not say. */
  serverLoad: Record<string, number>;
  selectedServerId: string | null;
  selectedSubscriptionId: string | null;
  settings: AppSettings;
  sessionStartedAt: number | null;
  downloadBytes: number;
  uploadBytes: number;
  trafficHistory?: readonly DailyTraffic[];
  logs: string[];
  busy: boolean;
  announcements: AppAnnouncement[];
  /** When the shared settings last matched the account. */
  settingsSyncedAt: number | null;
  /** Sign-ins on the user's other devices waiting for this app to approve them. */
  pendingApprovals: PendingApproval[];
  /** The user's other apps for the remote, docs/app-platform.md "Remote". */
  remote: RemoteSnapshot;
  /** LevikDrop: files between the user's own devices, docs/levik-drop.md. */
  drop: DropSnapshot;
  /** A sign-in started on this computer is waiting for approval. */
  loginPending: boolean;
  /** null until the account says whether the road is offered. */
  homeRoad: HomeRoadSnapshot | null;
  pauseUntil?: number | null;
  updateNews?: { version: string; title: string | null; notes: string | null };
  update: {
    status: UpdateStatus;
    version: string | null;
    progress: number | null;
    message: string | null;
    required?: boolean;
    releaseTitle?: string | null;
    releaseNotes?: string | null;
  };
}

/** The one button under a diagnosis; docs/app-platform.md "Diagnosis". */
export type DiagnosisAction = "retry" | "networkSettings" | "connect" | "bestServer" | "servers" | "support";

export const DIAGNOSIS_ACTIONS: readonly DiagnosisAction[] = ["retry", "networkSettings", "connect", "bestServer", "servers", "support"];

export function isDiagnosisAction(value: unknown): value is DiagnosisAction {
  return typeof value === "string" && (DIAGNOSIS_ACTIONS as readonly string[]).includes(value);
}

/** "It's not the VPN": one sentence and at most one button. */
export interface DiagnosisSummary {
  trial?: SiteTrialView;
  route?: string;
  /** A stable code for support, such as SERVICE_RESTRICTED. */
  verdict: string;
  text: string;
  action: DiagnosisAction | null;
  actionLabel: string | null;
}

export interface LoginChallenge {
  verificationUri: string;
  verificationCode: string | null;
  expiresAt: string;
  /** Shown large: the user picks it on a signed-in device, in Telegram or on the website. */
  matchNumber: number | null;
  /** The bot asks for the number there. */
  telegramUri: string | null;
  /** The account this computer was signed in to was asked on its other apps. */
  approvalRequested: boolean;
}

/** A QR this signed-in computer shows; a new device scans it or types the code. */
export interface DevicePairing {
  id: string;
  /** Drawn as the QR. */
  uri: string;
  /** XXXX-XXXX-XXXX, for a device without a camera. */
  code: string;
  expiresAt: string;
}

export type DevicePairingStatus =
  | { state: "pending" }
  | { state: "expired" }
  | { state: "connected"; deviceName: string | null };

export interface PendingApproval {
  id: string;
  deviceName: string;
  platformLabel: string;
  /** Three numbers; the new device shows one of them. */
  choices: number[];
  expiresAt: string;
}

export type ApprovalAnswerResult = "approved" | "declined";

export interface LevikDesktopApi {
  readonly locale: DesktopLocale;
  snapshot(): Promise<AppSnapshot>;
  login(openExternal?: boolean): Promise<LoginChallenge>;
  cancelLogin(): Promise<void>;
  logout(): Promise<void>;
  /** A number of the approval's choices, or null for "this is not me". */
  answerApproval(id: string, number: number | null): Promise<ApprovalAnswerResult>;
  refreshAccount(): Promise<void>;
  selectSubscription(subscriptionId: string): Promise<void>;
  selectServer(serverId: string): Promise<void>;
  /** The best server of a country, docs/app-platform.md "Server list". */
  selectCountry(countryCode: string): Promise<void>;
  /** «Автоматически» in the server list: Smart Auto picks the server, docs/app-platform.md "Smart Auto". */
  selectAutomatic(): Promise<void>;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  pauseVpn(minutes: 15 | 60): Promise<void>;
  connectGuest(invite: string): Promise<void>;
  disconnectGuest(): Promise<void>;
  importGuestInvite(): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;
  openExternal(url: string): Promise<void>;
  listProcesses(): Promise<MacApplication[]>;
  selectExecutable(): Promise<MacApplication | null>;
  pingServers(): Promise<void>;
  revokeDevice(subscriptionId: string, deviceId: string): Promise<void>;
  personalPaymentMethods(): Promise<PersonalMethod[]>;
  payPersonalIp(order: PersonalOrder): Promise<void>;
  setSubscriptionShield(subscriptionId: string, enabled: boolean): Promise<void>;
  authorizeActivation(code: string): Promise<void>;
  /** Signs this computer in with the code a signed-in device shows. */
  signInWithPairingCode(code: string): Promise<void>;
  /** A QR (and code) that signs a new device in to this account. */
  createDevicePairing(): Promise<DevicePairing>;
  devicePairingStatus(id: string): Promise<DevicePairingStatus>;
  cancelDevicePairing(id: string): Promise<void>;
  checkForUpdates(): Promise<void>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  /** Creates the note and returns the link. Copying is an explicit user action. */
  createSupportReport(includeLog?: boolean): Promise<string>;
  /** Checks the network, the VPN and popular services; the support report includes the result. */
  diagnose(site?: SiteRequest): Promise<DiagnosisSummary>;
  cancelDiagnosis(): Promise<void>;
  serviceTrial(action: SiteTrialAction, id: string): Promise<DiagnosisSummary>;
  applyDiagnosisAction(action: DiagnosisAction): Promise<DiagnosisSummary | void>;
  dismissAnnouncement(id: string): Promise<void>;
  /** Opens the page in the browser, signed in to the same account when possible. */
  openCabinet(target: CabinetTarget): Promise<void>;
  /** Loads the user's other apps; live events keep the list current for a while. */
  refreshRemote(): Promise<void>;
  /** Sends a command to another app of the account; disconnecting is not one. */
  sendRemoteCommand(deviceId: string, command: RemoteCommand): Promise<void>;
  /** Opens a diagnostics report collected for this app and copies its link. */
  openRemoteNote(commandId: string): Promise<void>;
  /** LevikDrop: the devices, today's limit and the transfers again. */
  refreshDrop(): Promise<void>;
  /** Sends files to another app of the account; null opens the file picker. */
  sendDropFiles(deviceId: string, files: readonly File[] | null): Promise<void>;
  /** Checks whether the drop contains files from the operating system. */
  hasSystemDropFiles(files: readonly File[]): boolean;
  /** Accept/decline an offer, or confirm/reject the code; `code` is the one the window showed. */
  answerDrop(transferId: string, answer: DropAnswer, code: string | null): Promise<void>;
  controlDrop(transferId: string, action: DropControl): Promise<void>;
  /** Picks the folder received files go to. */
  chooseDropFolder(): Promise<void>;
  /** Shows a received file in its folder. */
  showDropFiles(transferId: string): Promise<void>;
  /** «Пускать ко мне домой»: this computer becomes (or stops being) a home exit. */
  setHomeRoad(enabled: boolean): Promise<void>;
  onSnapshot(listener: (snapshot: AppSnapshot) => void): () => void;
  /** A levik:// link or a notification asks for a tab. */
  onNavigate(listener: (tab: AppTab) => void): () => void;
}

export const IPC = {
  ...DESKTOP_IPC,
} as const;
