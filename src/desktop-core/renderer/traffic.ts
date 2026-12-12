import { glyph } from "./glyph";
import type { ConnectionStatus, DailyTraffic } from "../shared/contracts";
import type { DesktopLocale } from "../shared/locale";

const WINDOW_MS = 60_000;
const WIDTH = 600;
const HEIGHT = 120;
const EMPTY_RATES = { downloadBytes: 0, uploadBytes: 0 };

type Counters = typeof EMPTY_RATES;
type Rate = Counters & { time: number };
type Session = Counters & { status: ConnectionStatus; sessionStartedAt: number | null };

/** Samples the cumulative counters on the rendering clock, independently of unrelated snapshots. */
export class TrafficRates {
  private session: number | null = null;
  private previous: Rate | null = null;
  private samples: Rate[] = [];

  sample({ status, sessionStartedAt, downloadBytes, uploadBytes }: Session, now: number): void {
    if (status !== "connected" || sessionStartedAt === null) {
      this.session = null;
      this.previous = null;
      this.samples = [];
      return;
    }
    const sample = { time: now, downloadBytes, uploadBytes };
    const previous = this.previous;
    if (this.session !== sessionStartedAt || !previous || downloadBytes < previous.downloadBytes || uploadBytes < previous.uploadBytes || now - previous.time >= WINDOW_MS) {
      this.session = sessionStartedAt;
      this.previous = sample;
      this.samples = [];
      return;
    }
    const elapsed = now - previous.time;
    if (elapsed < 1_000) return;
    this.previous = sample;
    this.samples.push({
      time: now,
      downloadBytes: (downloadBytes - previous.downloadBytes) * 1_000 / elapsed,
      uploadBytes: (uploadBytes - previous.uploadBytes) * 1_000 / elapsed,
    });
    this.samples = this.samples.filter((rate) => now - rate.time <= WINDOW_MS);
  }

  chart(): { latest: Counters; download: string; upload: string; peak: number } {
    const latest = this.samples.at(-1);
    if (!latest) return { latest: EMPTY_RATES, download: "", upload: "", peak: 0 };
    const max = Math.max(0, ...this.samples.flatMap((rate) => [rate.downloadBytes, rate.uploadBytes]));
    const points = (key: keyof Counters) => this.samples.map((rate) => {
      const x = WIDTH * (1 - (latest.time - rate.time) / WINDOW_MS);
      const y = HEIGHT - 2 - (HEIGHT - 4) * rate[key] / Math.max(1, max);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return { latest, peak: max, download: points("downloadBytes"), upload: points("uploadBytes") };
  }
}

const trafficCopy = {
  ru: {
    speed: "Скорость соединения", speedCaption: "Последние 60 секунд", download: "Получение", upload: "Отправка",
    history: "История трафика", historyCaption: "Последние 7 дней на этом устройстве",
    date: "Дата", downloaded: "Получено", uploaded: "Отправлено", perSecond: "/с",
    empty: "Данные появятся после подключения и передачи трафика.",
  },
  en: {
    speed: "Connection speed", speedCaption: "Last 60 seconds", download: "Download", upload: "Upload",
    history: "Traffic history", historyCaption: "Last 7 days on this device",
    date: "Date", downloaded: "Downloaded", uploaded: "Uploaded", perSecond: "/s",
    empty: "Traffic will appear here once you connect and transfer data.",
  },
};

export function speedPanel(locale: DesktopLocale, connected: boolean): string {
  const en = locale === "en";
  const label = trafficCopy[locale];
  const unit = en ? "Mbps" : "Мбит/с";
  const meter = (key: "download" | "upload", title: string) => `<div class="speed-meter ${key}">
    <div>${glyph(key, 16)}${title}</div>
    <strong data-speed-${key}>—</strong> <small>${unit}</small>
    <svg aria-hidden="true" viewBox="0 0 600 120" preserveAspectRatio="none" class="spark"><polyline data-mini-${key} /></svg>
  </div>`;
  const series = (dir: "download" | "upload") => `<g class="${dir}">
    <defs><linearGradient id="fade-${dir}" x2="0" y2="100%"><stop stop-color="currentColor" stop-opacity=".34"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <polygon data-fill-${dir} fill="url(#fade-${dir})"/><polyline data-traffic-${dir}/></g>`;
  return `<div class="speeds${connected ? "" : " idle"}">
    <div class="speed-meters">${meter("download", en ? label.download : "Загрузка")}${meter("upload", en ? label.upload : "Отдача")}</div>
    ${connected ? `<div class="speed-plot" role="img" aria-label="${label.speedCaption}">
      <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
        ${[0, 30, 60, 90, 120].map((y) => `<path d="M0 ${y}h600"/>`).join("")}
        ${series("download")}${series("upload")}
      </svg><div class="scale"><span data-peak></span><span>0</span></div>
      <div class="time-axis"><span>−60 ${en ? "s" : "с"}</span><span>−45</span><span>−30</span><span>−15</span><span>${en ? "Now" : "Сейчас"}</span></div>
    </div>` : `<div class="no-signal">${glyph("signal", 24)}${label.empty}</div>`}
  </div>`;
}

export function trafficTotals(locale: DesktopLocale, down: string, up: string): string {
  const copy = trafficCopy[locale];
  return `<div class="traffic-totals"><span>${copy.downloaded} <b data-download-bytes>${down}</b></span><span>${copy.uploaded} <b data-upload-bytes>${up}</b></span></div>`;
}

export function trafficStatsMarkup(locale: DesktopLocale = "ru", connected = true): string {
  const copy = trafficCopy[locale];
  return `<section class="card speed-card" aria-labelledby="traffic-speed-title">
    <header><h2 class="card-title" id="traffic-speed-title">${copy.speed}</h2><span>${copy.speedCaption}</span></header>
    ${speedPanel(locale, connected)}
  </section>
  <section class="card history-card" aria-labelledby="traffic-history-title">
    <h2 class="card-title" id="traffic-history-title">${copy.history}</h2>
    <p class="card-caption">${copy.historyCaption}</p>
    <div data-traffic-history></div>
  </section>`;
}

const dateFormatOptions = { day: "numeric", month: "short", timeZone: "UTC" } as const;
const dateFormatters = {
  ru: new Intl.DateTimeFormat("ru-RU", dateFormatOptions),
  en: new Intl.DateTimeFormat("en-US", dateFormatOptions),
};

export function trafficHistoryMarkup(days: readonly DailyTraffic[], formatBytes: (bytes: number) => string, locale: DesktopLocale = "ru"): string {
  const copy = trafficCopy[locale];
  const rows = days.slice(-7).reverse().flatMap((day) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(Date.parse(day.date))) return [];
    const date = dateFormatters[locale].format(new Date(day.date));
    return [`<tr><th scope="row"><time datetime="${day.date}">${date}</time></th><td>${formatBytes(day.downloadBytes)}</td><td>${formatBytes(day.uploadBytes)}</td></tr>`];
  }).join("");
  return rows ? `<table class="traffic-history"><thead><tr><th scope="col">${copy.date}</th><th scope="col">${copy.downloaded}</th><th scope="col">${copy.uploaded}</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="card-caption">${copy.empty}</p>`;
}

const rateFormats = {
  ru: new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }),
  en: new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }),
};

export function rateMbps(bytesPerSecond: number, locale: DesktopLocale): string {
  const rate = bytesPerSecond * 8 / 1_000_000;
  return rate > 0 && rate < 0.1 ? "<" + rateFormats[locale].format(0.1) : rateFormats[locale].format(rate);
}

export function updateTrafficChart(root: ParentNode, rates: TrafficRates, formatBytes: (bytes: number) => string, locale: DesktopLocale = "ru"): void {
  if (!root.querySelector("[data-speed-download]") || root.querySelector(".speeds.idle")) return;
  const { latest, download, upload, peak } = rates.chart();
  const axis = root.querySelector("[data-peak]");
  if (axis) axis.textContent = peak > 0 ? rateMbps(peak, locale) : "";
  for (const dir of ["download", "upload"] as const) {
    const points = dir === "download" ? download : upload;
    const value = latest[`${dir}Bytes`];
    const label = root.querySelector<HTMLElement>(`[data-speed-${dir}]`);
    if (label) {
      label.textContent = rateMbps(value, locale);
      label.title = `${formatBytes(Math.round(value))}${trafficCopy[locale].perSecond}`;
    }
    root.querySelector(`[data-traffic-${dir}]`)?.setAttribute("points", points);
    root.querySelector(`[data-mini-${dir}]`)?.setAttribute("points", points);
    const start = points.split(",", 1)[0];
    const end = points ? `${start},${HEIGHT} ${points} ${WIDTH},${HEIGHT}` : "";
    root.querySelector(`[data-fill-${dir}]`)?.setAttribute("points", end);
  }
}

function weekBars(days: readonly DailyTraffic[], formatBytes: (bytes: number) => string, locale: DesktopLocale): string {
  const recent = days.slice(-7).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && Number.isFinite(Date.parse(d.date)));
  if (!recent.length) return "";
  const totals = recent.map((day) => day.downloadBytes + day.uploadBytes);
  const max = Math.max(1, ...totals);
  const label = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const bars = recent.map((day, i) => {
    const sent = day.uploadBytes * 100 / max;
    const received = day.downloadBytes * 100 / max;
    return `<span title="${formatBytes(totals[i]!)}"><svg viewBox="0 0 22 100" preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y="${100 - received}" width="22" height="${received}" fill="var(--btn)"/>
      <rect x="0" y="${100 - sent - received}" width="22" height="${sent}" fill="var(--aqua)"/></svg>
      ${label.format(new Date(day.date))}</span>`;
  }).join("");
  return `<strong class="week-total">${formatBytes(totals.reduce((sum, n) => sum + n, 0))}</strong><div class="week-bars">${bars}</div>`;
}

const lastHistory = new WeakMap<HTMLElement, string>();
export function updateTrafficHistory(root: ParentNode, days: readonly DailyTraffic[], formatBytes: (bytes: number) => string, locale: DesktopLocale = "ru"): void {
  const container = root.querySelector<HTMLElement>("[data-traffic-history]");
  if (!container) return;
  const table = trafficHistoryMarkup(days, formatBytes, locale);
  const bars = weekBars(days, formatBytes, locale);
  const markup = bars ? `${bars}<details><summary>${locale === "en" ? "Daily breakdown" : "По дням"}</summary>${table}</details>` : table;
  if (lastHistory.get(container) === markup && container.firstChild) return;
  const opened = container.querySelector("details")?.open;
  container.innerHTML = markup;
  if (opened) container.querySelector("details")?.setAttribute("open", "");
  lastHistory.set(container, markup);
}
