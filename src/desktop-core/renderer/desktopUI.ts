import type { DesktopLocale } from "../shared/locale";
import type { PortableAppSettings, ConnectionStatus } from "../shared/contracts";
import { desktopMessages } from "./locale";
import { tabKeyShortcut } from "./accessibility";
import { glyph, type Glyph } from "./glyph";
import { connectionDial, type DialState } from "./connectionDial";
import { speedPanel, trafficTotals } from "./traffic";

type Mode = PortableAppSettings["routingMode"];
export type QuickDialog = "pause" | "mode";
type Escape = (value: string) => string;

export function effectiveTheme(theme: string, light: boolean): "light" | "dark" {
  return theme === "light" || (theme === "system" && light) ? "light" : "dark";
}

export function desktopNav(locale: DesktopLocale, current: string, user: string, plan: string, game: boolean, light: boolean, escape: Escape): string {
  const en = locale === "en";
  const { shell } = desktopMessages(locale);
  const initials = Array.from(user.trim())[0]?.toLocaleUpperCase(locale);
  const theme = light ? (en ? "Dark theme" : "Тёмная тема") : (en ? "Light theme" : "Светлая тема");
  function nav(id: string, name: string, image: Glyph, extra = ""): string {
    const shortcut = tabKeyShortcut(id);
    return `<button type="button" class="rail-link ${extra}" data-tab="${id}" aria-label="${name}" aria-current="${current === id ? "page" : "false"}"${shortcut ? ` aria-keyshortcuts="${shortcut}"` : ""}>
      <span class="rail-icon">${glyph(image)}</span><span>${name}</span></button>`;
  }
  const brand = `<span class="levik-mark" aria-hidden="true"></span>Levik VPN`;
  return `<aside class="app-rail">
    <button class="wordmark" data-tab="home" aria-label="Levik VPN · ${shell.home}">${brand}</button>
    <nav class="nav rail-nav" aria-label="${shell.navigation}">
      ${nav("home", shell.home, "home")}${nav("servers", shell.servers, "globe")}${nav("stats", shell.stats, "stats")}
      <span class="rail-divider"></span>
      ${nav("drop", "LevikDrop", "send", "rail-extra")}${nav("devices", en ? "Devices" : "Устройства", "devices", "rail-extra")}
      ${game ? nav("game", "Levik Game", "game", "rail-game") : ""}
      <button class="rail-link rail-help" id="rail-help">${glyph("help")}${en ? "Help" : "Помощь"}</button>
      ${nav("settings", en ? "Settings" : "Настройки", "settings", "rail-extra")}
      <button class="rail-link rail-profile" data-tab="profile" aria-label="${shell.profile}" aria-keyshortcuts="${tabKeyShortcut("profile")}" aria-current="${current === "profile" ? "page" : "false"}">
        <span class="rail-icon">${glyph("user")}</span><span>${shell.profile}</span>
        <span class="rail-avatar">${initials ? escape(initials) : glyph("user")}</span>
        <span class="rail-copy"><strong>${escape(user || "Levik Account")}</strong><small>${escape(plan || shell.profile)}</small></span>${glyph("chevron", 16)}
      </button>
    </nav>
  </aside>
  <div class="app-bar"><span class="wordmark">${brand}</span>
    <button class="round-tool" id="toggle-theme" aria-label="${theme}" title="${theme}">${glyph(light ? "moon" : "sun", 19)}</button>
    <button class="round-tool" data-tab="drop" aria-label="LevikDrop">${glyph("send")}</button>
    <button class="round-tool" data-tab="settings" aria-label="${en ? "Settings" : "Настройки"}">${glyph("settings")}</button>
  </div>`;
}

export type ServerChoice = {
  id: string;
  title: string;
  caption: string;
  flagSvg: string;
  reconnect?: string | undefined;
  latency?: number | null | undefined;
};

interface Dashboard {
  status: ConnectionStatus;
  busy: boolean;
  canDisconnect: boolean;
  disabled: boolean;
  pausedUntil: string;
  duration: string;
  selected: ServerChoice;
  favorites: ServerChoice[];
  options: string;
  canChoose: boolean;
  mode: Mode;
  detail: string;
  notice: string;
  uncertain: boolean;
  download: string;
  upload: string;
}

function routeName(locale: DesktopLocale, mode: Mode): string {
  return mode === "bypassRu" ? (locale === "en" ? "Smart" : "Умный") : desktopMessages(locale).routing[mode];
}

export function dashboard(model: Dashboard, locale: DesktopLocale, escape: Escape): string {
  const { status, selected, uncertain, pausedUntil, canDisconnect } = model;
  const en = locale === "en";
  const copy = desktopMessages(locale);
  const online = status === "connected";
  const waiting = status === "connecting" || status === "disconnecting" || status === "reconnecting";
  const paused = Boolean(pausedUntil) && status === "disconnected";
  const dial: DialState = waiting ? "waiting" : paused ? "paused" : status === "error" ? "error" : online ? "on" : "off";
  const heading = paused ? (en ? "VPN paused" : "VPN на паузе") : online && !en ? "VPN подключён" :
    status === "disconnected" && !en ? "VPN выключен" : copy.status[status];
  const action = paused ? (en ? "Resume" : "Возобновить") : waiting && canDisconnect ? copy.login.cancel :
    canDisconnect ? copy.home.disconnect : waiting ? heading : status === "error" ? (en ? "Try again" : "Повторить") : copy.home.connect;
  const description = paused ? `${copy.home.paused} ${pausedUntil}` : waiting || status === "error" ? model.detail :
    en ? "Traffic is going directly" : "Трафик идёт напрямую";
  const serverLabel = (item: ServerChoice) => {
    const ms = item.latency;
    const latency = ms != null && Number.isFinite(ms) && ms > 0
      ? `<span class="quick-ms${ms >= 100 ? " slow" : ""}">${glyph("signal", 17)}${copy.servers.latency(Math.round(ms))}</span>`
      : item.id ? `<span class="quick-ms" title="${ms === null ? copy.servers.noResponse : copy.servers.unmeasured}">${glyph("signal", 17)}—</span>` : "";
    return `<span class="quick-flag">${item.flagSvg || glyph("wand", 22)}</span>
      <span class="quick-label"><strong>${escape(item.title)}</strong>${item.caption || item.reconnect ? `<small class="${item.reconnect ? "reconnect" : ""}">${escape(item.reconnect || item.caption)}</small>` : ""}</span>
      ${latency}`;
  };
  const pause = en ? "Pause" : "Приостановить";
  const mode = en ? "VPN mode" : "Режим VPN";
  const diagnosis = en ? "Check connection" : "Проверить подключение";
  const favorites = model.favorites.map((item) =>
    `<button class="quick-pick" data-server-id="${escape(item.id)}" title="${escape([item.title, item.caption, item.reconnect].filter(Boolean).join(" · "))}" ${model.busy ? "disabled" : ""} aria-pressed="${item.id === selected.id && !uncertain}">${serverLabel(item)}</button>`).join("");
  return `<section class="dashboard ${dial}">
    <div class="focus-pane">
      <h1 class="screen-reader">${copy.shell.home}</h1>
      <div class="condition">
        <div class="connection-title" role="status">${online && !uncertain ? glyph("shield", 28) : ""}${heading}</div>
        ${online ? `<span class="elapsed" data-session-duration>${model.duration}</span>` : `<span class="state-caption">${escape(description || copy.home.connectHint)}</span>`}
        ${online && model.detail ? `<span class="session-detail" role="status">${escape(model.detail)}</span>` : ""}
      </div>
      ${connectionDial(dial, action, model.disabled)}
      <div class="power-actions">${online ?
        `<button id="pause-open" aria-haspopup="dialog" ${model.busy ? "disabled" : ""}>${glyph("pause", 15)}${pause}${glyph("down", 15)}</button>` :
        `<button id="power-action" ${model.disabled ? "disabled" : ""}>${action}</button>`}</div>
      <div class="quick-route card">
        <label class="quick-location">${serverLabel(selected)}${glyph("chevron", 17)}
          <select id="home-server-select" aria-label="${copy.home.quickServer}" ${model.canChoose ? "" : "disabled"}>${model.options}</select>
        </label>
        <button id="mode-open" aria-haspopup="dialog"><span class="quick-flag">${glyph("split", 21)}</span><strong>${mode}</strong>
          <span>${routeName(locale, model.mode)}</span>${glyph("chevron", 17)}</button>
      </div>
      ${model.notice}
      ${!online && !waiting && status !== "error" && model.detail && !paused ? `<p class="dashboard-detail">${escape(model.detail)}</p>` : ""}
      ${status === "error" ? `<button id="home-diagnosis-button" class="text-action">${diagnosis}</button>` : ""}
    </div>
    <aside class="session-pane">
      <section class="session-box card">
        <header><h2>${en ? "Current session" : "Текущий сеанс"}</h2><button class="round-tool" data-tab="stats" aria-label="${copy.shell.stats}">${glyph("arrowUpRight", 18)}</button></header>
        ${speedPanel(locale, online)}
        ${trafficTotals(locale, online ? model.download : "—", online ? model.upload : "—")}
        <button class="mini-stats-link" data-tab="stats" aria-label="${copy.shell.stats}"></button>
      </section>
      <section class="favorites-box card">
        <header><h2>${en ? "Favorites" : "Избранное"}</h2><button class="text-action" data-tab="servers">${en ? "All servers" : "Все серверы"}${glyph("chevron", 14)}</button></header>
        ${favorites || `<button class="add-favorite" data-tab="servers">${glyph("star", 23)}${en ? "Star servers to see them here" : "Отметьте серверы звёздочкой"}</button>`}
      </section>
    </aside>
  </section>`;
}

export function quickDialog(kind: QuickDialog, locale: DesktopLocale, current: Mode, minutes: 15 | 60): string {
  const en = locale === "en";
  const title = kind === "mode" ? (en ? "VPN mode" : "Режим VPN") : (en ? "Pause VPN" : "Пауза VPN");
  const routes: [Mode, Glyph, string][] = [
    ["bypassRu", "split", en ? "Russian sites and services open directly. Other traffic uses the VPN." : "Российские сайты и сервисы открываются напрямую, остальные через VPN."],
    ["global", "globe", en ? "All traffic uses the VPN, with your exclusions applied." : "Весь трафик проходит через VPN с учётом ваших исключений."],
    ["blockedOnly", "layers", en ? "Only sites on the blocked list use the VPN." : "Через VPN открываются только сайты из списка заблокированных ресурсов."],
  ];
  const body = kind === "pause" ? `
    <p>${en ? "Traffic will go directly until the VPN resumes automatically." : "Трафик временно пойдёт напрямую. После паузы VPN включится автоматически."}</p>
    <div class="pause-choices">
      <button data-minutes="15" aria-pressed="${minutes === 15}">${en ? "15 minutes" : "15 минут"}</button>
      <button data-minutes="60" aria-pressed="${minutes === 60}">${en ? "1 hour" : "1 час"}</button>
    </div>
    <button id="pause-confirm" class="button primary">${en ? "Pause" : "Приостановить"}</button>` :
    `<p>${en ? "Choose which traffic uses the VPN." : "Выберите, что пойдёт через VPN."}</p>
    ${routes.map(([id, image, note]) => `<button class="mode-choice" data-mode="${id}" aria-pressed="${current === id}">
      ${glyph(image)}<span><strong>${routeName(locale, id)}</strong><small>${note}</small></span><span class="choice-tick">${current === id ? glyph("check", 15) : ""}</span>
    </button>`).join("")}
    <button class="text-action" id="quick-routes">${glyph("settings", 18)}${en ? "Routing settings" : "Настроить маршруты"}${glyph("chevron", 17)}</button>`;
  return `<div class="dialog-backdrop" id="quick-overlay"><section class="quick-dialog card" role="dialog" aria-modal="true" aria-labelledby="quick-dialog-title">
    <header><h2 id="quick-dialog-title">${title}</h2><button class="round-tool" id="quick-close" aria-label="${en ? "Close" : "Закрыть"}">${glyph("close")}</button></header>
    ${body}</section></div>`;
}
