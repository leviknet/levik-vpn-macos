import type { ConnectionStatus, PortableAppSettings } from "./contracts";
import type { DesktopLocale } from "./locale";

const russian = {
  tray: {
    status: { disconnected: "не подключено", connecting: "подключение", connected: "подключено", reconnecting: "восстановление", disconnecting: "отключение", error: "ошибка" } satisfies Record<ConnectionStatus, string>,
    routing: { global: "Весь трафик", bypassRu: "Сайты вне России", blockedOnly: "Выбранные сайты" } satisfies Record<PortableAppSettings["routingMode"], string>,
    pausedUntil: (time: string) => `Пауза до ${time}`,
    pause: "Пауза VPN", pause15: "На 15 минут", pause60: "На 1 час", favorites: "Избранные страны", mode: "Режим VPN",
    hide: "Скрыть Levik VPN", show: "Открыть Levik VPN", connect: "Подключить", disconnect: "Отключить", rules: "Мои правила…", quit: "Выход",
  },
  dialog: {
    startupError: "Levik VPN не удалось запустить",
    updateFailed: "Обновление не установлено",
    updateFailedHelp: "Повторите установку на Главной или отключите обновления при выходе в настройках.",
    shutdownFailed: "Не удалось снять защиту сети",
    shutdownFailedHelp: "Повторите отключение VPN перед выходом, чтобы не оставить сеть заблокированной.",
    disconnectFailed: "Не удалось отключить VPN",
    disconnectFailedHelp: "Повторите отключение, чтобы снять защиту сети.",
    actionFailed: "Не удалось выполнить действие", actionFailedHelp: "Повторите действие в приложении.",
    guestInviteLinux: "Выберите гостевое приглашение с телефона", guestInviteWindows: "Приглашение с телефона",
    guestInviteFilter: "Приглашение Levik", connect: "Подключиться",
    selectLinuxApp: "Выберите приложение Linux", selectWindowsApp: "Выберите приложение Windows", windowsAppsFilter: "Приложения Windows", add: "Добавить",
    filesToSend: "Файлы для передачи", send: "Отправить", dropFolder: "Папка для полученных файлов", choose: "Выбрать",
  },
};

const english: typeof russian = {
  tray: {
    status: { disconnected: "disconnected", connecting: "connecting", connected: "connected", reconnecting: "reconnecting", disconnecting: "disconnecting", error: "connection error" },
    routing: { global: "All traffic", bypassRu: "Sites outside Russia", blockedOnly: "Selected sites" },
    pausedUntil: (time) => `Paused until ${time}`,
    pause: "Pause VPN", pause15: "For 15 minutes", pause60: "For 1 hour", favorites: "Favorite countries", mode: "VPN mode",
    hide: "Hide Levik VPN", show: "Open Levik VPN", connect: "Connect", disconnect: "Disconnect", rules: "My rules…", quit: "Quit",
  },
  dialog: {
    startupError: "Levik VPN could not start",
    updateFailed: "Could not install the update",
    updateFailedHelp: "Retry from Home or turn off updates on exit in Settings.",
    shutdownFailed: "Could not remove network protection",
    shutdownFailedHelp: "Retry disconnecting the VPN before you quit so the network can be unblocked.",
    disconnectFailed: "Could not disconnect the VPN",
    disconnectFailedHelp: "Retry disconnecting to remove network protection.",
    actionFailed: "Could not complete the action", actionFailedHelp: "Retry the action in the app.",
    guestInviteLinux: "Choose a guest invitation from a phone", guestInviteWindows: "Invitation from a phone",
    guestInviteFilter: "Levik invitation", connect: "Connect",
    selectLinuxApp: "Choose a Linux application", selectWindowsApp: "Choose a Windows application", windowsAppsFilter: "Windows applications", add: "Add",
    filesToSend: "Files to send", send: "Send", dropFolder: "Folder for received files", choose: "Choose",
  },
};

export function nativeMessages(locale: DesktopLocale): typeof russian {
  return locale === "en" ? english : russian;
}
