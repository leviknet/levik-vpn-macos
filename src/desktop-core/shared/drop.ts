/** LevikDrop as the window sees it, docs/levik-drop.md. Files, keys and sockets stay in the main process. */

import type { DesktopLocale } from "./locale";

export type DropPlatform = "android" | "windows" | "macos" | "linux";
export type DropState = "offered" | "active" | "paused" | "done" | "declined" | "cancelled" | "failed" | "expired";

export const DROP_PLATFORM_LABELS: Record<DropPlatform, string> = { android: "Android", windows: "Windows", macos: "macOS", linux: "Linux" };

export interface DropDeviceLabel {
  name: string;
  tag: string;
}

export function dropDeviceText(label: DropDeviceLabel): string {
  return `${label.name} ${label.tag}`;
}

export interface DropDevice extends DropDeviceLabel {
  deviceId: string;
  platform: DropPlatform;
  /** The app said in the last minutes that it can receive. */
  ready: boolean;
  /** The app has a LevikDrop version (it registered a key once). */
  supported: boolean;
}

export interface DropFile {
  name: string;
  size: number;
}

/** What the window asks the user about one transfer. */
export interface DropPrompt {
  /** offer: the receiver accepts or declines; confirm: the codes must match before files move. */
  kind: "offer" | "confirm";
  /** Shown on both screens when the other device's key is not known yet ("123 456"). */
  code: string | null;
  trust: "trusted" | "new" | "changed";
}

export interface DropTransfer {
  id: string;
  role: "sender" | "receiver";
  peerDeviceId: string;
  peerName: string;
  peerPlatform: DropPlatform | null;
  state: DropState;
  reason: string | null;
  fileCount: number;
  totalBytes: number;
  /** Names and sizes, when this app knows them (always for the sender). */
  files: DropFile[] | null;
  doneBytes: number;
  bytesPerSecond: number | null;
  /** How the bytes go right now; null without a session. */
  path: "relay" | "lan" | null;
  route?: "auto" | "lan" | "relay";
  /** waiting: the other app is not connected yet. */
  link: "connecting" | "waiting" | "session" | "retrying" | null;
  prompt: DropPrompt | null;
  /** Ephemeral session code, including when only the peer needs verification. */
  verificationCode?: string | null;
  /** Receiver: where the files go. */
  folder: string | null;
  /** Receiver: some files are in place and can be shown in the folder. */
  saved: boolean;
  createdAt: number;
  finishedAt: number | null;
}

export interface DropSnapshot {
  /** The website offers LevikDrop. */
  available: boolean;
  loadedAt: number | null;
  currentDevice: DropDeviceLabel | null;
  devices: DropDevice[];
  transfers: DropTransfer[];
  quota: { limitBytes: number; usedBytes: number; resetsAt: number } | null;
  limits: { maxFiles: number; maxBytes: number };
  /** Where received files go unless changed. */
  folder: string;
  error: string | null;
}

export type DropAnswer = "accept" | "decline" | "confirm" | "reject";
export type DropControl = "pause" | "resume" | "relay" | "cancel";

export const DROP_ANSWERS: readonly DropAnswer[] = ["accept", "decline", "confirm", "reject"];
export const DROP_CONTROLS: readonly DropControl[] = ["pause", "resume", "relay", "cancel"];

export function isDropAnswer(value: unknown): value is DropAnswer {
  return typeof value === "string" && (DROP_ANSWERS as readonly string[]).includes(value);
}

export function isDropControl(value: unknown): value is DropControl {
  return typeof value === "string" && (DROP_CONTROLS as readonly string[]).includes(value);
}

export function isOpenDropState(state: DropState): boolean {
  return state === "offered" || state === "active" || state === "paused";
}

export function formatDropBytes(bytes: number, locale: DesktopLocale = "ru"): string {
  const english = locale === "en";
  if (bytes < 1024) return `${bytes} ${english ? "B" : "Б"}`;
  const units = english ? ["KB", "MB", "GB"] : ["КБ", "МБ", "ГБ"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const shown = value >= 100 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1);
  return `${english ? shown : shown.replace(".", ",")} ${units[unit]}`;
}

/** "1 файл", "2 файла", "5 файлов". */
export function dropFileCount(count: number, locale: DesktopLocale = "ru"): string {
  if (locale === "en") return `${count} ${count === 1 ? "file" : "files"}`;
  const tens = count % 100;
  const ones = count % 10;
  const word = tens >= 11 && tens <= 14 ? "файлов" : ones === 1 ? "файл" : ones >= 2 && ones <= 4 ? "файла" : "файлов";
  return `${count} ${word}`;
}

const failureText: Record<DesktopLocale, Record<string, string>> = {
  ru: {
    source_changed: "файл изменился на отправителе",
    integrity: "файл повреждён в пути",
    storage_full: "не хватило места на получателе",
    storage_error: "не удалось записать файл",
    source_unreadable: "не удалось прочитать файл",
    protocol: "ошибка соединения приложений",
    key_rejected: "коды не совпали",
  },
  en: {
    source_changed: "the file changed on the sender",
    integrity: "the file was corrupted in transit",
    storage_full: "not enough storage on the receiver",
    storage_error: "could not save the file",
    source_unreadable: "could not read the file",
    protocol: "the apps could not connect",
    key_rejected: "the codes did not match",
  },
} as const;

const statusText = {
  ru: {
    compareSender: "Сверьте код с отправителем",
    checkingDirect: "Проверяем прямое соединение…",
    compareDevices: "Сверьте код на обоих устройствах",
    waitingAccept: (peer: string) => `Ждём, пока примут на «${peer}»…`,
    waitingDevice: (peer: string) => `Ждём «${peer}»… Levik VPN должен быть открыт на нём.`,
    lanOffer: "Напрямую по локальной сети · без лимитов LevikDrop",
    relayOffer: "Через сервер · до 20 файлов и 2 ГБ",
    checkingRoute: "Проверяем маршрут и получаем список файлов…",
    waitingPhone: (peer: string) => `Ждём «${peer}»… Откройте Levik на телефоне.`,
    waitingResume: (peer: string) => `Ждём «${peer}»… Передача продолжится сама.`,
    lanTransfer: "Передаём напрямую по локальной сети",
    relayTransfer: "Передаём через сервер Levik",
    pausedLan: "Пауза: нужна локальная сеть. Переход на сервер — только вручную.",
    pausedQuota: "Пауза: дневной лимит передачи через сервер исчерпан",
    paused: "На паузе",
    delivered: "Доставлено",
    received: "Получено",
    peerDeclined: (peer: string) => `«${peer}» отклонил файлы`,
    youDeclined: "Вы отклонили файлы",
    revoked: "Отменено: устройство вышло из аккаунта",
    cancelled: "Отменено",
    unknownFailure: "ошибка передачи",
    failed: "Не удалось:",
    expired: "Время ожидания истекло",
  },
  en: {
    compareSender: "Compare the code with the sender",
    checkingDirect: "Checking the direct connection…",
    compareDevices: "Compare the code on both devices",
    waitingAccept: (peer: string) => `Waiting for “${peer}” to accept…`,
    waitingDevice: (peer: string) => `Waiting for “${peer}”… Open Levik VPN on that device.`,
    lanOffer: "Direct over the local network · no LevikDrop limits",
    relayOffer: "Via relay · up to 20 files and 2 GB",
    checkingRoute: "Checking the route and getting the file list…",
    waitingPhone: (peer: string) => `Waiting for “${peer}”… Open Levik on the phone.`,
    waitingResume: (peer: string) => `Waiting for “${peer}”… The transfer will resume automatically.`,
    lanTransfer: "Transferring directly over the local network",
    relayTransfer: "Transferring via the Levik relay",
    pausedLan: "Paused: a local network is required. Switch to the relay manually.",
    pausedQuota: "Paused: the daily relay transfer limit has been reached",
    paused: "Paused",
    delivered: "Delivered",
    received: "Received",
    peerDeclined: (peer: string) => `“${peer}” declined the files`,
    youDeclined: "You declined the files",
    revoked: "Cancelled: the device signed out",
    cancelled: "Cancelled",
    unknownFailure: "transfer error",
    failed: "Failed:",
    expired: "Transfer timed out",
  },
} as const;

/** One line under the transfer. */
export function dropStatusText(transfer: DropTransfer, locale: DesktopLocale = "ru"): string {
  const t = statusText[locale];
  const peer = transfer.peerName;
  if (transfer.role === "receiver" && transfer.verificationCode && !transfer.prompt && transfer.state === "offered" && transfer.files === null) return t.compareSender;
  switch (transfer.state) {
    case "offered":
      if (transfer.role === "sender") {
        if (transfer.route && !transfer.path) return t.checkingDirect;
        if (transfer.prompt?.kind === "confirm") return t.compareDevices;
        return transfer.link === "session" ? t.waitingAccept(peer) : t.waitingDevice(peer);
      }
      return transfer.prompt ? (transfer.path === "lan" ? t.lanOffer : t.relayOffer) : t.checkingRoute;
    case "active":
      if (transfer.prompt?.kind === "confirm") return t.compareDevices;
      if (transfer.link !== "session") return transfer.peerPlatform === "android"
        ? t.waitingPhone(peer)
        : t.waitingResume(peer);
      return transfer.path === "lan" ? t.lanTransfer : t.relayTransfer;
    case "paused":
      if (transfer.reason === "lan") return t.pausedLan;
      if (transfer.reason === "quota") return t.pausedQuota;
      return t.paused;
    case "done":
      return transfer.role === "sender" ? t.delivered : t.received;
    case "declined":
      return transfer.role === "sender" ? t.peerDeclined(peer) : t.youDeclined;
    case "cancelled":
      return transfer.reason === "device_revoked" ? t.revoked : t.cancelled;
    case "failed":
      return `${t.failed} ${failureText[locale][transfer.reason ?? ""] ?? t.unknownFailure}`;
    case "expired":
      return t.expired;
  }
}
