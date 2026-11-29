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
  update: {
    checking: "Проверяем обновления…", downloading: "Загрузка обновления…",
    downloaded: "Обновление готово к установке", packagedOnly: "Обновления проверяются только в установленной сборке",
    noUpdateForDevice: "Для этого устройства пока нет обновлений", filesMissing: "Файлы обновления недоступны",
    policyUnavailable: "Не удалось проверить доступность обновления", upToDate: "Установлена актуальная версия",
    available: (version: string) => `Доступна версия ${version}`,
    checkFirst: "Сначала проверьте наличие обновления", notDownloaded: "Обновление ещё не загружено",
    verifyingUpdate: "Проверка обновления…", verifyingApp: "Проверка приложения…",
    preparingInstall: "Подготовка к установке…", installFailed: "Не удалось запустить установку",
    notPublished: "Обновления пока не опубликованы", networkFailure: "Сервер обновлений недоступен. Повторите попытку позже.",
    failed: "Не удалось выполнить обновление. Повторите попытку позже.", checkFailed: "Не удалось проверить обновления",
    notificationTitle: (version: string) => `Доступна новая версия Levik VPN ${version}`,
    notificationBody: "Откройте приложение, чтобы скачать и установить обновление.",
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
  update: {
    checking: "Checking for updates…", downloading: "Downloading update…",
    downloaded: "The update is ready to install", packagedOnly: "Update checks are available in the installed app",
    noUpdateForDevice: "No update is available for this device yet", filesMissing: "The update files are unavailable",
    policyUnavailable: "Could not check update availability", upToDate: "You have the latest version",
    available: (version) => `Version ${version} is available`,
    checkFirst: "Check for an update first", notDownloaded: "The update has not been downloaded yet",
    verifyingUpdate: "Verifying the update…", verifyingApp: "Verifying the app…",
    preparingInstall: "Preparing to install…", installFailed: "Could not start installation",
    notPublished: "No updates have been published yet", networkFailure: "The update server is unavailable. Try again later.",
    failed: "Could not complete the update. Try again later.", checkFailed: "Could not check for updates",
    notificationTitle: (version) => `Levik VPN ${version} is available`,
    notificationBody: "Open the app to download and install the update.",
  },
};

export function nativeMessages(locale: DesktopLocale): typeof russian {
  return locale === "en" ? english : russian;
}
