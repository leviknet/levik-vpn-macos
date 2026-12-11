import type { AccessView } from "../shared/access";
import type { DesktopLocale } from "../shared/locale";

export function accessCard(view: AccessView, locale: DesktopLocale, busy: boolean): string {
  const en = locale === "en";
  const title: Record<AccessView, string> = en ? {
    loading: "Checking access…", accountError: "Signed in. Could not load subscriptions.",
    profileError: "Could not load the VPN profile", deviceLimit: "No device slots left",
    trial: "Try Levik VPN", plans: "Choose your first plan", renew: "Your subscription has ended",
    limited: "Mobile data limit reached", disabled: "This subscription is unavailable",
  } : {
    loading: "Проверяем доступ…", accountError: "Вход выполнен. Не удалось загрузить подписки",
    profileError: "Не удалось загрузить профиль VPN", deviceLimit: "Все места для устройств заняты",
    trial: "Попробуйте Levik VPN", plans: "Подписки пока нет", renew: "Подписка закончилась",
    limited: "Пакет LTE исчерпан", disabled: "Эта подписка недоступна",
  };
  const action = {
    trial: en ? "Try for free" : "Попробовать бесплатно",
    plans: en ? "Choose a plan" : "Выбрать тариф",
    renew: en ? "Renew subscription" : "Продлить подписку",
    limited: en ? "View data packs" : "Посмотреть пакеты трафика",
    deviceLimit: en ? "Manage devices" : "Управлять устройствами",
    disabled: en ? "View subscription" : "Открыть подписку",
    loading: "", accountError: "", profileError: "",
  }[view];
  const retry = !action || view === "deviceLimit" || view === "disabled";
  return `<section class="connection-card card access-card" aria-live="polite">
    <h1>${title[view]}</h1>
    ${view === "loading" ? '<span class="spinner"></span>' : `
      ${action ? `<button class="button primary" id="access-action" ${busy ? "disabled" : ""}>${action}</button>` : ""}
      <button class="button ${action ? "" : "primary"}" id="access-retry" ${busy ? "disabled" : ""}>
        ${retry ? en ? "Try again" : "Повторить" : en ? "Already paid? Refresh" : "Я уже оплатил — обновить"}
      </button>
      <button class="button compact" id="home-diagnosis-button">${en ? "Check connection" : "Проверить подключение"}</button>`}
    </section>`;
}
