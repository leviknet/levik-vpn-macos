import { createHash } from "node:crypto";
import type { PortableTunnelServer } from "../../shared/contracts";
import type { ServiceRouteSession } from "./serviceRouteSession";

type MainServer = PortableTunnelServer & { countryCode: string; nodeId?: string | null; tuic?: unknown; trustTunnel?: unknown };
type ManualRoutes = Pick<ServiceRouteSession, "canSelectMain" | "selectMain" | "mainSelectionCertain">;

/** Profile refreshes can retain a server ID while changing credentials or transport. */
export function mainServerSourceKey(server: MainServer): string {
  return createHash("sha256").update(JSON.stringify([server.outbound, server.tuic ?? null, server.trustTunnel ?? null,
    server.countryCode, server.nodeId ?? null])).digest("hex");
}

export function canManualHotSwitch(
  server: MainServer | undefined, profileServer: MainServer | undefined,
  installed: ReadonlyMap<string, string> | undefined, routes: ManualRoutes | undefined,
): boolean {
  if (!server || !profileServer || !installed || !routes || server.tuic || server.trustTunnel) return false;
  const key = mainServerSourceKey(server);
  return installed.get(server.id) === key && mainServerSourceKey(profileServer) === key && routes.canSelectMain?.(server.id) === true;
}

export function selectMain(routes: ManualRoutes, serverId: string): ReturnType<ManualRoutes["selectMain"]> {
  return routes.selectMain(serverId).catch(() => ({ status: routes.mainSelectionCertain === false ? "uncertain" : "failed" }));
}
