import type { ConnectionStatus } from "./contracts";

export interface HotSwitchStatus {
  phase: "preparing" | "applied" | "failed" | "uncertain";
  targetServerId: string;
  message: string;
}

export interface HotSwitchSnapshot {
  status: ConnectionStatus;
  selectedServerId: string | null;
  hotSwitch?: HotSwitchStatus | null;
  hotSwitchServerIds?: readonly string[];
}
