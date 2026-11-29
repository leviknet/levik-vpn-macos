import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { DailyTraffic } from "../../shared/contracts";

const RETENTION_DAYS = 7;
const SAVE_DELAY_MS = 15_000;

function dateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const dateParts = [date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0"));
  return [year, ...dateParts].join("-");
}

function recentDates(now: number): string[] {
  const local = new Date(now);
  return Array.from({ length: RETENTION_DAYS }, (_, index) =>
    dateKey(new Date(local.getFullYear(), local.getMonth(), local.getDate() - RETENTION_DAYS + 1 + index)));
}

function isByteCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isDailyTraffic(value: unknown): value is DailyTraffic {
  return Boolean(value && typeof value === "object" && "date" in value && typeof value.date === "string"
    && "downloadBytes" in value && isByteCount(value.downloadBytes) && "uploadBytes" in value && isByteCount(value.uploadBytes));
}

export class TrafficHistory {
  private readonly days = new Map<string, DailyTraffic>();
  private revision = 0;
  private savedRevision = 0;
  private loading: Promise<void> | null = null;
  private saving: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly filePath: string) {}

  load(): Promise<void> {
    this.loading ??= this.restore();
    return this.loading;
  }

  private async restore(): Promise<void> {
    const source = await readFile(this.filePath, "utf8").catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
      throw error;
    });
    if (!source) return;
    let parsed: unknown;
    try { parsed = JSON.parse(source); } catch { return; }
    if (!Array.isArray(parsed)) return;
    const dates = new Set(recentDates(Date.now()));
    const savedDays = new Map(parsed.filter(isDailyTraffic).filter(({ date }) => dates.has(date)).map((day) => [day.date, day]));
    for (const day of savedDays.values()) this.add(day);
  }

  private add(day: DailyTraffic): void {
    const previous = this.days.get(day.date);
    this.days.set(day.date, {
      date: day.date,
      downloadBytes: Math.min(Number.MAX_SAFE_INTEGER, (previous?.downloadBytes ?? 0) + day.downloadBytes),
      uploadBytes: Math.min(Number.MAX_SAFE_INTEGER, (previous?.uploadBytes ?? 0) + day.uploadBytes),
    });
  }

  record(downloadBytes: number, uploadBytes: number, now = Date.now()): void {
    if (!isByteCount(downloadBytes) || !isByteCount(uploadBytes) || downloadBytes + uploadBytes === 0) return;
    const date = new Date(now);
    if (!Number.isFinite(date.getTime())) return;
    const dates = new Set(recentDates(now));
    for (const known of this.days.keys()) if (!dates.has(known)) this.days.delete(known);
    this.add({ date: dateKey(date), downloadBytes, uploadBytes });
    this.revision++;
    if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush().catch(() => { /* A later sample or shutdown retries the save. */ });
      }, SAVE_DELAY_MS);
      this.timer.unref();
    }
  }

  history(now = Date.now()): readonly DailyTraffic[] {
    return recentDates(now).flatMap((date) => {
      const day = this.days.get(date);
      return day ? [day] : [];
    });
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.load().catch(() => { /* The current process can still retain newly measured totals. */ });
    while (this.savedRevision !== this.revision) {
      this.saving ??= this.persist().finally(() => { this.saving = null; });
      await this.saving;
    }
  }

  private async persist(): Promise<void> {
    const revision = this.revision;
    const body = JSON.stringify(this.history());
    const pending = `${this.filePath}.${randomUUID()}.tmp`;
    await mkdir(dirname(this.filePath), { recursive: true });
    try {
      await writeFile(pending, body, { encoding: "utf8", flag: "wx", mode: 0o600, flush: true });
      await rename(pending, this.filePath);
      this.savedRevision = revision;
    } finally {
      await rm(pending, { force: true }).catch(() => {});
    }
  }
}
