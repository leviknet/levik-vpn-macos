import type { DesktopLocale } from "../shared/locale";
import type { HotSwitchSnapshot } from "../shared/hotSwitch";

const ru = {
  routeNotConfirmed: "Маршрут не подтверждён",
  routeIndeterminate: "Текущий маршрут не подтверждён",
  routeIndeterminateDetail: "VPN работает, но текущий маршрут не подтверждён.",
  hotSwitchHint: "HotSwitch сохраняет открытые соединения. Переходы с пометкой «с переподключением» перезапускают VPN.",
  hotSwitchPreparing: "HotSwitch: проверяем новый сервер",
  hotSwitchApplied: "Сервер переключён",
  hotSwitchFailed: "Смена сервера не выполнена",
  reconnectHint: "Закрыть текущие соединения и заново подключить выбранный сервер",
  reconnectAll: "Переподключить всё",
  reconnectRequired: "с переподключением",
  reconnectPossible: "возможны переподключения",
};
const en: typeof ru = {
  routeNotConfirmed: "Route not confirmed",
  routeIndeterminate: "The current route is unconfirmed",
  routeIndeterminateDetail: "The VPN is active, but the current route is unconfirmed.",
  hotSwitchHint: "HotSwitch keeps open connections active. Options marked “requires reconnecting” restart the VPN.",
  hotSwitchPreparing: "HotSwitch is checking the new server",
  hotSwitchApplied: "Server switched",
  hotSwitchFailed: "Could not switch servers",
  reconnectHint: "Close current connections and reconnect using the selected server",
  reconnectAll: "Reconnect all",
  reconnectRequired: "requires reconnecting",
  reconnectPossible: "may require reconnecting",
};
export function hotSwitchMessages(locale: DesktopLocale) {
  return locale === "en" ? en : ru;
}

/** The warning belongs on the choice before a click, including protocol variants. */
export function serverSwitchLabel(state: HotSwitchSnapshot | null, serverId: string, locale: DesktopLocale = "ru"): string | null {
  if (!state || state.status !== "connected") return null;
  if (state.selectedServerId === serverId && state.hotSwitchServerIds?.includes(serverId) && state.hotSwitch?.phase !== "uncertain") return null;
  return state.hotSwitchServerIds?.includes(serverId) ? "HotSwitch" : hotSwitchMessages(locale).reconnectRequired;
}

/** A country button can choose any of its servers; do not promise a hot switch for a mixed group. */
export function countrySwitchLabel(state: HotSwitchSnapshot | null, serverIds: readonly string[], locale: DesktopLocale = "ru"): string | null {
  if (!state || state.status !== "connected") return null;
  if (state.selectedServerId && serverIds.includes(state.selectedServerId)) return serverSwitchLabel(state, state.selectedServerId, locale);
  return serverIds.length && serverIds.every((id) => state.hotSwitchServerIds?.includes(id))
    ? "HotSwitch" : hotSwitchMessages(locale).reconnectPossible;
}

export function renderHotSwitchNotice(
  state: HotSwitchSnapshot | null, locale: DesktopLocale, escapeHtml: (text: string) => string,
): string {
  const change = state?.status === "connected" ? state.hotSwitch : null;
  const hotCopy = hotSwitchMessages(locale);
  if (!change) return "";
  const preparing = change.phase === "preparing";
  const warning = change.phase === "failed" || change.phase === "uncertain";
  const title = preparing ? hotCopy.hotSwitchPreparing : change.phase === "applied" ? hotCopy.hotSwitchApplied
    : change.phase === "uncertain" ? hotCopy.routeNotConfirmed : hotCopy.hotSwitchFailed;
  return `<div class="hot-switch-notice ${warning ? "warning" : ""}" role="status" aria-live="polite" aria-busy="${preparing}"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(change.message)}</span>${preparing || !change.targetServerId ? "" : `<button class="button secondary" id="hot-switch-reconnect" title="${hotCopy.reconnectHint}">${hotCopy.reconnectAll}</button>`}</div>`;
}
