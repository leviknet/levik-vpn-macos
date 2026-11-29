import type { DesktopLocale } from "../../shared/locale";

const ru: Readonly<Record<string, string>> = {
  device_limit_reached: "Достигнут лимит устройств. Откройте управление подпиской и отвяжите старое устройство.",
  subscription_not_found: "Подписка не найдена",
  subscription_inactive: "Подписка неактивна или истекла",
  unauthorized: "Сессия истекла. Войдите снова.",
  invalid_activation_code: "Проверьте код активации",
  activation_not_found: "Код активации не найден или срок его действия истёк",
  pairing_expired: "Код не найден или устарел. Обновите QR-код на устройстве, где вы уже вошли.",
  pairing_used: "Этот код уже использован. Создайте новый на устройстве, где вы уже вошли.",
  pairing_not_found: "QR-код больше не действует. Создайте новый.",
  pairing_unavailable: "Вход по QR-коду сейчас недоступен. Попробуйте позже.",
  rate_limited: "Слишком много попыток. Попробуйте позже.",
  app_update_required: "Обновите Levik VPN: эта версия приложения не поддерживает Levik Game.",
  drop_unavailable: "Передача файлов сейчас недоступна. Попробуйте позже.",
  subscription_required: "Для передачи файлов нужна активная подписка.",
  device_not_found: "Устройство не найдено в аккаунте.",
  device_not_ready: "Устройство сейчас не может принять файлы: откройте на нём Levik VPN.",
  upgrade_required: "Обновите Levik на устройстве получателя для передачи с выбором маршрута.",
  relay_limits: "Через сервер можно передать до 20 файлов и 2 ГБ. Используйте локальную сеть.",
  device_busy: "Одно из устройств уже передаёт файлы. Дождитесь окончания.",
  quota_exceeded: "Дневной лимит передачи через сервер (20 ГБ) исчерпан. Он обновится завтра.",
  transfer_not_found: "Передача не найдена.",
  transfer_ended: "Передача уже завершена.",
  invalid_action: "Это действие сейчас недоступно.",
};

const en: Readonly<Record<string, string>> = {
  device_limit_reached: "The device limit has been reached. Open subscription settings and remove a device.",
  subscription_not_found: "Subscription not found",
  subscription_inactive: "The subscription is inactive or has expired.",
  unauthorized: "Your session expired. Sign in again.",
  invalid_activation_code: "Check your activation code.",
  activation_not_found: "The activation code is invalid or has expired.",
  pairing_expired: "The code is invalid or has expired. Refresh the QR code on a device where you are already signed in.",
  pairing_used: "This code has already been used. Create a new one on a device where you are already signed in.",
  pairing_not_found: "This QR code has expired. Create a new one.",
  pairing_unavailable: "QR sign-in is unavailable. Try again later.",
  rate_limited: "Too many attempts. Try again later.",
  app_update_required: "Update Levik VPN to use Levik Game.",
  drop_unavailable: "File transfer is unavailable. Try again later.",
  subscription_required: "An active subscription is required to transfer files.",
  device_not_found: "This device is not in your account.",
  device_not_ready: "This device cannot receive files yet. Open Levik VPN on it.",
  upgrade_required: "Update Levik VPN on the receiving device to choose a transfer route.",
  relay_limits: "Server transfers are limited to 20 files and 2 GB. Use a local network.",
  device_busy: "One device is already transferring files. Wait for the transfer to finish.",
  quota_exceeded: "Your daily 20 GB server transfer limit has been reached. It resets tomorrow.",
  transfer_not_found: "Transfer not found.",
  transfer_ended: "The transfer has ended.",
  invalid_action: "This action is unavailable.",
};

export function apiErrorMessage(code: string, locale: DesktopLocale): string {
  const messages = locale === "en" ? en : ru;
  return Object.hasOwn(messages, code) ? messages[code]! : code;
}
