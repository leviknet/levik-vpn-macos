import { openExistingRouteProbe, ROUTE_PROBE_TARGETS } from "./routeProbe";
import { robustLatency } from "./serverPinger";
import type { ServiceRouteAuth } from "./serviceRoutes";

type Candidate = { id: string; port: number };
type Round = {
  auth: ServiceRouteAuth;
  network: string | null;
  candidates: readonly Candidate[];
  eligible: (id: string) => boolean;
  changed: () => void;
};

/** Display-only fallback for sessions started before direct measurements finished.
 * The existing authenticated listener pins each request to its own outbound.
 * These samples never participate in Smart Auto or change the selected route. */
export class TunnelPings {
  private auth: ServiceRouteAuth | undefined;
  private network: string | null = null;
  private readonly results = new Map<string, number | null>();
  private readonly pending = new Set<string>();
  private controller = new AbortController();

  get hasResults(): boolean { return this.results.size !== 0; }

  clear(): void {
    this.controller.abort();
    this.controller = new AbortController();
    this.auth = undefined;
    this.results.clear();
    this.pending.clear();
  }

  fill(latencies: Record<string, number | null>, ids: readonly string[], auth: ServiceRouteAuth | undefined, network: string | null): void {
    if (!auth || auth !== this.auth || network !== this.network) return;
    for (const id of ids) {
      const value = this.results.get(id);
      if (latencies[id] == null && value !== undefined) latencies[id] = value;
    }
  }

  async refresh(round: Round): Promise<void> {
    if (this.auth !== round.auth || this.network !== round.network) {
      this.clear();
      this.auth = round.auth;
      this.network = round.network;
    }
    const { signal } = this.controller;
    const queue = round.candidates.filter(({ id }) => !this.pending.has(id) && round.eligible(id));
    for (const { id } of queue) this.pending.add(id);
    const worker = async (): Promise<void> => {
      while (!signal.aborted) {
        const candidate = queue.shift();
        if (!candidate) return;
        const { id, port } = candidate;
        try {
          if (!round.eligible(id)) continue;
          const value = await probeLatency(port, round.auth, signal);
          if (signal.aborted || !round.eligible(id)) continue;
          this.results.set(id, value);
          round.changed();
        } finally {
          if (!signal.aborted) this.pending.delete(id);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
  }
}

async function probeLatency(port: number, auth: ServiceRouteAuth, signal: AbortSignal): Promise<number | null> {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
  try {
    const probe = await openExistingRouteProbe(port, auth, deadline, { verifyData: false });
    try {
      for (const target of ROUTE_PROBE_TARGETS.latency) {
        if (deadline.aborted) break;
        const answer = await probe.latency(target).catch(() => null);
        const ms = robustLatency(answer?.values.filter((value) => Number.isFinite(value) && value > 0) ?? []);
        if (ms !== null) return Math.max(1, Math.round(ms));
      }
    } finally { await probe.close(); }
  } catch { /* A closed or unavailable listener provides no measurement. */ }
  return null;
}
