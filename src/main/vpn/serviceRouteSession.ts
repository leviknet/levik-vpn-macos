import { ServiceRouteSession as SharedServiceRouteSession, type ServiceRouteSessionOptions } from "../../desktop-core/main/vpn/serviceRouteSession";
import { measureRouteCandidates, openExistingRouteProbe } from "./routeProbe";
import type { ServiceRouteStatus } from "./serviceRoutes";
import * as transport from "./serviceRouteTransport";

export type { MainSwitchResult, SmartAutoSessionHooks } from "../../desktop-core/main/vpn/serviceRouteSession";

export class ServiceRouteSession extends SharedServiceRouteSession {
  constructor(report: (status: ServiceRouteStatus) => void, options: ServiceRouteSessionOptions = {}) {
    super(report, options, {
      measureRouteCandidates,
      openExistingRouteProbe,
      overrideServiceRoute: transport.overrideServiceRoute,
      probeServiceRoute: transport.probeServiceRoute,
      probeServiceRouteDns: transport.probeServiceRouteDns,
      queryServiceRouteStatistics: transport.queryServiceRouteStatistics,
    });
  }
}
