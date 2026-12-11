export type DesktopUpdateChannel = "stable" | "beta";

/** Fields used by the platform-independent settings and node selection code. */
export interface PortableAppSettings {
  routingMode: "global" | "bypassRu" | "blockedOnly";
  automaticServer: boolean;
  autoReconnect: boolean;
  killSwitch: boolean;
  useDoh: boolean;
  antiDpiEnabled: boolean;
  antiDpiPackets: string;
  antiDpiLength: string;
  antiDpiInterval: string;
  favoriteNodes: string | null;
  sharePresence: boolean;
  dnsServer: string;
}

export interface PortableTunnelServer {
  id: string;
  outbound: Record<string, unknown>;
}

export interface ProtocolAdvice {
  preferred: readonly string[];
  avoid: readonly string[];
}

export type ProtocolName =
  | "vless-reality" | "vless-xhttp" | "vless-ws" | "vless-grpc" | "vless-tcp"
  | "hysteria2" | "tuic" | "trojan" | "shadowsocks" | "relay" | "yandex" | "other";

export type ConnectionStatus = "disconnected" | "connecting" | "connected" | "reconnecting" | "disconnecting" | "error";

export interface DailyTraffic {
  date: string;
  downloadBytes: number;
  uploadBytes: number;
}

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

export type DiagnosisAction = "retry" | "networkSettings" | "connect" | "bestServer" | "servers" | "support";

export interface DiagnosisSummary {
  route?: string;
  trial?: import("./serviceCheck").SiteTrialView;
  /** A stable code for support, such as SERVICE_RESTRICTED. */
  verdict: string;
  text: string;
  action: DiagnosisAction | null;
  actionLabel: string | null;
}
