import type { DesktopLocale } from "../../shared/locale";
import type { DiagnosisSummary } from "../../shared/contracts";
import type { ServiceRouteSession } from "../vpn/serviceRouteSession";

type RepairResult = "recovered" | "none" | "failed" | "cancelled" | "uncertain";
export function repairResult(code: RepairResult, locale: DesktopLocale): DiagnosisSummary {
  const text = (locale === "en" ? {
    recovered: "Switched servers. The connection check passed. Your saved server preference is unchanged.",
    none: "No alternative is available for a live switch. Choose a server manually.",
    failed: "The alternative failed the connection check. The original route is still selected.",
    cancelled: "The connection changed or the check was cancelled. Please check again.",
    uncertain: "Could not confirm the active route. Check the connection again.",
  } : {
    recovered: "Сменили сервер и проверили соединение. Интернет отвечает. Сохранённый выбор сервера не меняли.",
    none: "Нет доступной замены без разрыва соединения. Выберите сервер вручную.",
    failed: "Другой сервер не прошёл проверку. Выбран прежний маршрут.",
    cancelled: "Проверка отменена или подключение изменилось. Повторите проверку.",
    uncertain: "Не удалось подтвердить текущий маршрут. Проверьте подключение ещё раз.",
  })[code];
  return { verdict: "REPAIR_" + code.toUpperCase(), text, action: code === "none" ? "servers" : null,
    actionLabel: code === "none" ? locale === "en" ? "Choose a server" : "Выбрать сервер" : null };
}

/** One live replacement. Never call connect, tear down a tunnel or change a saved preference. */
export async function tryAlternative(options: {
  routes: Pick<ServiceRouteSession, "selectMain" | "setAutomaticEnabled" | "mainServerId" | "mainSelectionCertain">;
  id: string;
  current: () => boolean;
  canRestoreAuto: () => boolean;
  test: () => Promise<boolean>;
  locale: DesktopLocale;
}): Promise<DiagnosisSummary> {
  const { routes, id, locale, current } = options;
  const previous = routes.mainServerId;
  if (!previous || previous === id || !routes.mainSelectionCertain) return repairResult("none", locale);
  if (!current()) return repairResult("cancelled", locale);
  let code: RepairResult;
  let verified = false;
  try {
    const result = await routes.selectMain(id, async () => {
      verified = current() && await options.test() && current();
      return verified;
    });
    if (result.status === "uncertain" || !routes.mainSelectionCertain) code = "uncertain";
    else if (!current() || result.status === "cancelled") code = "cancelled";
    else if (result.status === "unsupported") code = "none";
    else if (result.status === "applied" && verified && routes.mainServerId === id) code = "recovered";
    else code = routes.mainServerId === previous ? "failed" : "uncertain";
  } catch {
    code = "uncertain";
  }
  if (options.canRestoreAuto()) {
    const restored = await routes.setAutomaticEnabled(true).catch(() => false);
    if (!restored) code = "uncertain";
  }
  return repairResult(code, locale);
}
