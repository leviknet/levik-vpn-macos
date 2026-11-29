import type { KeyObject } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import { dirname } from "node:path";
import { CONFIG_KEY_ID, configTimestamp, serviceEndpoints, verifyConfigSignature } from "./serviceEndpoints";

const MAX_BODY_BYTES = 1_048_576;
const MAX_SIGNATURE_BYTES = 512;
const MAX_CACHE_BYTES = Math.ceil(MAX_BODY_BYTES * 4 / 3) + 1024;
const REFRESH_INTERVAL_MS = 12 * 60 * 60_000;
const RETRY_INTERVAL_MS = 15 * 60_000;
const CLOCK_SKEW_MS = 5 * 60_000;

interface RoutingSnapshot {
  sequence: number;
  expiresAt: number;
  russianCidrs: string[];
}

function cidrs(value: unknown, version: 4 | 6, minimum: number, maximum: number): string[] | null {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) return null;
  const ranges: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length > 44) return null;
    const [address, prefix, extra] = item.split("/");
    if (extra !== undefined || !address || !prefix || !/^[1-9][0-9]{0,2}$/.test(prefix) ||
        Number(prefix) > (version === 4 ? 32 : 128) || isIP(address) !== version) return null;
    ranges.push(item);
  }
  return ranges;
}

export function verifyRoutingAsset(
  body: Buffer,
  signature: string,
  key?: KeyObject,
  now = Date.now(),
): RoutingSnapshot | null {
  if (!body.length || body.length > MAX_BODY_BYTES) return null;
  try {
    if (!verifyConfigSignature(body, signature, key)) return null;
    const value: unknown = JSON.parse(body.toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const doc = value as Record<string, unknown>;
    const issued = configTimestamp(doc.issuedAt);
    const expiresAt = configTimestamp(doc.expiresAt);
    if (doc.schema !== 1 || doc.keyId !== CONFIG_KEY_ID ||
        typeof doc.sequence !== "number" || !Number.isSafeInteger(doc.sequence) || doc.sequence < 1 ||
        issued === null || expiresAt === null || expiresAt <= issued || issued > now + CLOCK_SKEW_MS) return null;
    const ipv4 = cidrs(doc.ruIpv4, 4, 1000, 16_000);
    const ipv6 = cidrs(doc.ruIpv6, 6, 100, 6000);
    if (!ipv4 || !ipv6) return null;
    return { sequence: doc.sequence, expiresAt, russianCidrs: [...ipv4, ...ipv6] };
  } catch {
    return null;
  }
}

export class RoutingAssetsStore {
  private snapshot: RoutingSnapshot | null = null;
  private pending: Promise<void> | null = null;
  private nextAttemptAt = 0;

  constructor(
    private readonly path: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly key?: KeyObject,
  ) {}

  russianCidrs(): readonly string[] | undefined {
    return this.snapshot && this.snapshot.expiresAt > Date.now() ? this.snapshot.russianCidrs : undefined;
  }

  async load(): Promise<void> {
    try {
      if ((await stat(this.path)).size > MAX_CACHE_BYTES) return;
      const value: unknown = JSON.parse(await readFile(this.path, "utf8"));
      if (!value || typeof value !== "object" || !("body" in value) || !("signature" in value) ||
          typeof value.body !== "string" || typeof value.signature !== "string") return;
      const snapshot = verifyRoutingAsset(Buffer.from(value.body, "base64"), value.signature, this.key);
      if (snapshot && snapshot.sequence >= (this.snapshot?.sequence ?? 0)) this.snapshot = snapshot;
    } catch {
      // Missing or corrupt cache: use the bundled GeoIP data.
    }
  }

  refresh(): Promise<void> {
    if (this.pending) return this.pending;
    if (Date.now() < this.nextAttemptAt) return Promise.resolve();
    this.nextAttemptAt = Date.now() + RETRY_INTERVAL_MS;
    this.pending = this.fetchNewer().finally(() => { this.pending = null; });
    return this.pending;
  }

  private async fetchNewer(): Promise<void> {
    for (const configUrl of serviceEndpoints().configUrls) {
      try {
        const url = new URL("levik-routing-v1.json", configUrl).href;
        const signal = AbortSignal.timeout(8000);
        const [body, bytes] = await Promise.all([
          this.download(url, MAX_BODY_BYTES, signal),
          this.download(`${url}.sig`, MAX_SIGNATURE_BYTES, signal),
        ]);
        if (!body || !bytes) continue;
        const signature = bytes.toString("utf8");
        const snapshot = verifyRoutingAsset(body, signature, this.key);
        if (!snapshot || snapshot.expiresAt <= Date.now() || snapshot.sequence < (this.snapshot?.sequence ?? 0)) continue;
        if (snapshot.sequence > (this.snapshot?.sequence ?? 0)) {
          await mkdir(dirname(this.path), { recursive: true });
          const temporary = `${this.path}.tmp`;
          await writeFile(temporary, JSON.stringify({ body: body.toString("base64"), signature }), { mode: 0o600, flush: true });
          await rename(temporary, this.path);
          this.snapshot = snapshot;
        }
        this.nextAttemptAt = Date.now() + REFRESH_INTERVAL_MS;
        return;
      } catch {
        // Each mirror is independent.
      }
    }
  }

  private async download(url: string, limit: number, signal: AbortSignal): Promise<Buffer | null> {
    const response = await this.fetchImpl(url, { credentials: "omit", redirect: "error", cache: "no-store", signal });
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
      await response.body?.cancel();
      return null;
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    const reader = response.body.getReader();
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) return Buffer.concat(chunks, length);
        length += result.value.length;
        if (length > limit) {
          await reader.cancel();
          return null;
        }
        chunks.push(result.value);
      }
    } finally {
      reader.releaseLock();
    }
  }
}
