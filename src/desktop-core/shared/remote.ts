import type { DesktopLocale } from "./locale";

/**
 * The remote, docs/app-platform.md "Remote". Disconnecting is deliberately not
 * a command: an app answers "unsupported" to anything outside this list.
 */
export const REMOTE_COMMANDS = ["connect", "auto_server", "refresh_profile", "check_update", "collect_diagnostics"] as const;
export type RemoteCommand = (typeof REMOTE_COMMANDS)[number];

export type RemoteCommandState = "pending" | "delivered" | "done" | "failed" | "unsupported" | "expired";

export interface RemoteDevice {
  /** The id the app sends as X-HWID. */
  deviceId: string;
  name: string;
  platform: "android" | "windows" | "macos" | "linux";
  appVersion: string | null;
  current: boolean;
  /** The app asks for commands, so the remote reaches it. */
  remote: boolean;
  online: boolean;
  vpnConnected: boolean;
  country: string | null;
}

export interface IssuedCommand {
  id: string;
  deviceId: string;
  command: RemoteCommand;
  state: RemoteCommandState;
  detail: string | null;
}

export interface RemoteSnapshot {
  devices: RemoteDevice[];
  commands: IssuedCommand[];
  /** Diagnostics links opened with this app's key, by command id. */
  notes: Record<string, string>;
  loadedAt: number | null;
}

export const REMOTE_COMMAND_LABELS: Record<RemoteCommand, string> = {
  connect: "Подключить",
  auto_server: "Автовыбор сервера",
  refresh_profile: "Обновить профиль",
  check_update: "Проверить обновление",
  collect_diagnostics: "Собрать диагностику",
};

const ENGLISH_COMMAND_LABELS: Record<RemoteCommand, string> = {
  connect: "Connect",
  auto_server: "Auto-select server",
  refresh_profile: "Refresh profile",
  check_update: "Check for updates",
  collect_diagnostics: "Collect diagnostics",
};

export function remoteCommandLabel(command: string, locale: DesktopLocale = "ru"): string {
  const labels = locale === "en" ? ENGLISH_COMMAND_LABELS : REMOTE_COMMAND_LABELS;
  return isRemoteCommand(command) ? labels[command] : command;
}

export function isRemoteCommand(value: unknown): value is RemoteCommand {
  return typeof value === "string" && (REMOTE_COMMANDS as readonly string[]).includes(value);
}

export function isFinalState(state: RemoteCommandState): boolean {
  return state === "done" || state === "failed" || state === "unsupported" || state === "expired";
}

const remoteCopy = {
  ru: {
    pendingOfflinePhone: "Отправлено. Телефон получит команду, когда откроет Levik VPN.",
    pending: "Отправлено, ждём устройство…",
    delivered: "Устройство получило команду и выполняет её…",
    updateAvailable: (version: string) => `Доступна версия ${version}: приложение предложит обновиться.`,
    upToDate: "Обновлений нет: стоит последняя версия.",
    diagnosticsReady: "Диагностика собрана.",
    done: "Готово.",
    needsPermission: "Не получилось: на устройстве нужно один раз разрешить VPN.",
    failed: "Не получилось выполнить команду на устройстве.",
    unsupported: "Эта версия приложения не умеет выполнять такую команду.",
    expired: "Устройство не ответило за 10 минут.",
    idlePhone: "Телефон получает команды, пока на нём включён VPN или открыт Levik VPN.",
    idleDesktop: "Компьютер получает команды, пока на нём запущен Levik VPN.",
  },
  en: {
    pendingOfflinePhone: "Sent. The phone will receive the command when Levik VPN is opened.",
    pending: "Sent. Waiting for the device…",
    delivered: "The device received the command and is running it…",
    updateAvailable: (version: string) => `Version ${version} is available. The app will offer the update.`,
    upToDate: "The app is up to date.",
    diagnosticsReady: "Diagnostics collected.",
    done: "Done.",
    needsPermission: "The device needs VPN permission before it can connect.",
    failed: "The device could not run the command.",
    unsupported: "This app version does not support the command.",
    expired: "The device did not respond within 10 minutes.",
    idlePhone: "The phone receives commands while its VPN is on or Levik VPN is open.",
    idleDesktop: "The computer receives commands while Levik VPN is running.",
  },
};

/** One line about the last command for the device. */
export function remoteStatusText(command: IssuedCommand, device: RemoteDevice | undefined, locale: DesktopLocale = "ru"): string {
  const copy = remoteCopy[locale];
  switch (command.state) {
    case "pending":
      return device?.platform === "android" && !device.online ? copy.pendingOfflinePhone : copy.pending;
    case "delivered":
      return copy.delivered;
    case "done":
      if (command.command === "check_update") {
        return command.detail?.startsWith("available:")
          ? copy.updateAvailable(command.detail.slice("available:".length))
          : copy.upToDate;
      }
      return command.command === "collect_diagnostics" ? copy.diagnosticsReady : copy.done;
    case "failed":
      return command.detail === "vpn_permission" ? copy.needsPermission : copy.failed;
    case "unsupported":
      return copy.unsupported;
    case "expired":
      return copy.expired;
  }
}

export function remoteIdleHint(device: RemoteDevice, locale: DesktopLocale = "ru"): string {
  const copy = remoteCopy[locale];
  return device.platform === "android" ? copy.idlePhone : copy.idleDesktop;
}
