import { serviceEndpoints } from "../platform/serviceEndpoints";

const DISCOVERY_TIMEOUT_MS = 4_500;
const VERIFIED_ORIGIN_MS = 60_000;
const FAILED_ORIGIN_MS = 15_000;

export const DEFAULT_API_ORIGIN = "https://api.cloudnote-sync.xyz";

export class ApiEndpoints {
  /** Null in production: the hosts come from the signed endpoints document. */
  private readonly fixed: URL | null;
  private selected: URL | null = null;
  private verifiedUntil = 0;
  private pending: Promise<URL> | null = null;
  private readonly failed = new Map<string, number>();

  constructor(baseUrl: string, private readonly refreshEndpoints: () => Promise<boolean> = async () => false) {
    const origin = new URL(baseUrl);
    if (origin.protocol !== "https:" || origin.pathname !== "/" ||
        origin.username || origin.password || origin.search || origin.hash) {
      throw new Error("Mobile API requires an HTTPS origin without credentials, path, query or fragment");
    }
    // An explicit development override must never receive production credentials
    // through an implicit cross-origin retry.
    this.fixed = baseUrl === DEFAULT_API_ORIGIN ? null : origin;
  }

  invalidate(origin: URL): void {
    if (origin !== this.selected) return;
    this.failed.set(origin.origin, Date.now() + FAILED_ORIGIN_MS);
    this.selected = null;
    this.verifiedUntil = 0;
  }

  async resolve(): Promise<URL> {
    if (this.fixed) return this.fixed;
    if (this.selected && Date.now() < this.verifiedUntil && this.activeOrigin(this.selected)) return this.selected;
    if (!this.pending) {
      this.pending = this.discover().finally(() => { this.pending = null; });
    }
    return this.pending;
  }

  private activeOrigin(origin: URL): boolean {
    return serviceEndpoints().apiOrigins.includes(origin.origin);
  }

  private async discover(): Promise<URL> {
    const controller = new AbortController();
    const unavailable = new Error("Levik API is unavailable");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(unavailable), DISCOVERY_TIMEOUT_MS);
    });
    try {
      let origin = await Promise.race([this.probeWithRefresh(controller.signal), timeout]);
      if (!this.activeOrigin(origin)) origin = await Promise.race([this.probe(controller.signal), timeout]);
      if (!this.activeOrigin(origin)) throw unavailable;
      this.selected = origin;
      this.verifiedUntil = Date.now() + VERIFIED_ORIGIN_MS;
      return origin;
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }

  /** When every known host fails, a newer signed document may name working ones. */
  private async probeWithRefresh(signal: AbortSignal): Promise<URL> {
    try {
      return await this.probe(signal);
    } catch (error) {
      signal.throwIfAborted();
      if (!await this.refreshEndpoints()) throw error;
      signal.throwIfAborted();
      return this.probe(signal);
    }
  }

  private async probe(signal: AbortSignal): Promise<URL> {
    const now = Date.now();
    for (const [origin, retryAt] of this.failed) {
      if (retryAt <= now) this.failed.delete(origin);
    }
    const origins = serviceEndpoints().apiOrigins;
    const preferred = origins.filter((origin) => !this.failed.has(origin));
    try {
      return await Promise.any((preferred.length ? preferred : origins).map(async (value) => {
        const origin = new URL(value);
        // Discover availability without credentials before sending a signed
        // operation. A failed POST is never replayed on a different origin.
        const response = await fetch(new URL("/api/health", origin), {
          method: "GET",
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal,
        });
        if (!response.ok || !response.headers.get("content-type")?.toLowerCase().includes("application/json")
            || Number(response.headers.get("content-length") ?? "0") > 1_024) {
          throw new Error("Invalid health response");
        }
        const body = await response.text();
        if (body.length > 1_024) throw new Error("Invalid health response");
        const health: unknown = JSON.parse(body);
        if (typeof health !== "object" || health === null || !("ok" in health) || health.ok !== true) {
          throw new Error("Invalid health response");
        }
        return origin;
      }));
    } catch {
      throw new Error("Levik API is unavailable");
    }
  }
}
