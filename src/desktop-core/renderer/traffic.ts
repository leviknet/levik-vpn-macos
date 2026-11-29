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

  chart(): { latest: Counters; download: string; upload: string } {
    const latest = this.samples.at(-1);
    if (!latest) return { latest: EMPTY_RATES, download: "", upload: "" };
    const max = Math.max(1, ...this.samples.flatMap((rate) => [rate.downloadBytes, rate.uploadBytes]));
    const points = (key: keyof Counters) => this.samples.map((rate) => {
      const x = WIDTH * (1 - (latest.time - rate.time) / WINDOW_MS);
      const y = HEIGHT - 2 - (HEIGHT - 4) * rate[key] / max;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return { latest, download: points("downloadBytes"), upload: points("uploadBytes") };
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

export function trafficStatsMarkup(locale: DesktopLocale = "ru"): string {
  const copy = trafficCopy[locale];
  return `<section class="section card traffic-card" aria-labelledby="traffic-speed-title">
    <h2 class="card-title" id="traffic-speed-title">${copy.speed}</h2>
    <p class="card-caption">${copy.speedCaption}</p>
    <div class="traffic-legend"><span class="traffic-download">${copy.download} <strong data-speed-download></strong></span><span class="traffic-upload">${copy.upload} <strong data-speed-upload></strong></span></div>
    <svg class="traffic-chart" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
      <polyline class="traffic-download" data-traffic-download points="" />
      <polyline class="traffic-upload" data-traffic-upload points="" />
    </svg>
  </section>
  <section class="section card traffic-card" aria-labelledby="traffic-history-title">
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

export function updateTrafficChart(root: ParentNode, rates: TrafficRates, formatBytes: (bytes: number) => string, locale: DesktopLocale = "ru"): void {
  const downloadLabel = root.querySelector("[data-speed-download]");
  if (!downloadLabel) return;
  const { latest, download, upload } = rates.chart();
  const uploadLabel = root.querySelector("[data-speed-upload]");
  const { perSecond } = trafficCopy[locale];
  downloadLabel.textContent = `${formatBytes(Math.round(latest.downloadBytes))}${perSecond}`;
  if (uploadLabel) uploadLabel.textContent = `${formatBytes(Math.round(latest.uploadBytes))}${perSecond}`;
  root.querySelector("[data-traffic-download]")?.setAttribute("points", download);
  root.querySelector("[data-traffic-upload]")?.setAttribute("points", upload);
}

export function updateTrafficHistory(root: ParentNode, days: readonly DailyTraffic[], formatBytes: (bytes: number) => string, locale: DesktopLocale = "ru"): void {
  const container = root.querySelector<HTMLElement>("[data-traffic-history]");
  if (!container) return;
  const markup = trafficHistoryMarkup(days, formatBytes, locale);
  if (container.innerHTML !== markup) container.innerHTML = markup;
}
