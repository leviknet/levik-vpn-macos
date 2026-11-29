import type { ConnectionStatus, DailyTraffic } from "../shared/contracts";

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

export function trafficStatsMarkup(): string {
  return `<section class="section card traffic-card" aria-labelledby="traffic-speed-title">
    <h2 class="card-title" id="traffic-speed-title">Скорость соединения</h2>
    <p class="card-caption">Последние 60 секунд</p>
    <div class="traffic-legend"><span class="traffic-download">Получение <strong data-speed-download></strong></span><span class="traffic-upload">Отправка <strong data-speed-upload></strong></span></div>
    <svg class="traffic-chart" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
      <polyline class="traffic-download" data-traffic-download points="" />
      <polyline class="traffic-upload" data-traffic-upload points="" />
    </svg>
  </section>
  <section class="section card traffic-card" aria-labelledby="traffic-history-title">
    <h2 class="card-title" id="traffic-history-title">История трафика</h2>
    <p class="card-caption">Последние 7 дней на этом устройстве</p>
    <div data-traffic-history></div>
  </section>`;
}

const dateFormatter = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short", timeZone: "UTC" });

export function trafficHistoryMarkup(days: readonly DailyTraffic[], formatBytes: (bytes: number) => string): string {
  const rows = days.slice(-7).reverse().flatMap((day) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(Date.parse(day.date))) return [];
    const date = dateFormatter.format(new Date(day.date));
    return [`<tr><th scope="row"><time datetime="${day.date}">${date}</time></th><td>${formatBytes(day.downloadBytes)}</td><td>${formatBytes(day.uploadBytes)}</td></tr>`];
  }).join("");
  return rows ? `<table class="traffic-history"><thead><tr><th scope="col">Дата</th><th scope="col">Получено</th><th scope="col">Отправлено</th></tr></thead><tbody>${rows}</tbody></table>`
    : '<p class="card-caption">Данные появятся после подключения и передачи трафика.</p>';
}

export function updateTrafficChart(root: ParentNode, rates: TrafficRates, formatBytes: (bytes: number) => string): void {
  const downloadLabel = root.querySelector("[data-speed-download]");
  if (!downloadLabel) return;
  const { latest, download, upload } = rates.chart();
  const uploadLabel = root.querySelector("[data-speed-upload]");
  downloadLabel.textContent = `${formatBytes(Math.round(latest.downloadBytes))}/с`;
  if (uploadLabel) uploadLabel.textContent = `${formatBytes(Math.round(latest.uploadBytes))}/с`;
  root.querySelector("[data-traffic-download]")?.setAttribute("points", download);
  root.querySelector("[data-traffic-upload]")?.setAttribute("points", upload);
}

export function updateTrafficHistory(root: ParentNode, days: readonly DailyTraffic[], formatBytes: (bytes: number) => string): void {
  const container = root.querySelector<HTMLElement>("[data-traffic-history]");
  if (!container) return;
  const markup = trafficHistoryMarkup(days, formatBytes);
  if (container.innerHTML !== markup) container.innerHTML = markup;
}
