import type { DesktopLocale } from "../desktop-core/shared/locale";
import type { AppSnapshot } from "../shared/contracts";
import { GUEST_CONNECTION_STEPS, GUEST_INVITE_WARNING } from "../shared/sharing";

type Action = (operation: () => Promise<void>) => Promise<unknown> | void;

const russian = {
  connected: "Интернет через телефон", connecting: "Подключение к телефону…", expired: "Время доступа закончилось",
  blocked: "Соединение с телефоном прервано", title: "Получить интернет от телефона", phone: "Телефон", until: "доступ до",
  protected: "Трафик этого подключения идёт через телефон владельца и его VPN. При потере связи автоматического перехода на обычный интернет не будет, пока работает системная защита Levik.",
  reconnect: "Для повторного подключения проверьте Wi-Fi и раздачу телефона. Кнопка «Завершить гостевой режим» отключает гостевой туннель и снимает его сетевые ограничения.",
  retry: "Повторить подключение", stop: "Завершить гостевой режим",
  intro: "Подключитесь через Android-телефон с работающим Levik VPN. Root на телефоне не нужен.",
  steps: GUEST_CONNECTION_STEPS as readonly string[], invite: "Гостевое приглашение", warning: GUEST_INVITE_WARNING,
  connect: "Подключиться через телефон", file: "Выбрать файл приглашения", back: "Назад",
  proxyTitle: "Подключиться без гостевого режима: настроить прокси вручную",
  proxyIntro: "Этот способ подходит браузеру и приложениям, которые поддерживают прокси. Он не защищает автоматически весь компьютер.",
  proxyBefore: [
    "На телефоне выберите «Поделиться VPN → Без приложения», включите точку доступа и подключите компьютер к её Wi-Fi.",
    "Сохраните прежние настройки прокси или сделайте их снимок. Особенно важно сохранить адрес корпоративного прокси или PAC.",
  ],
  proxy: {
    macos: [
      "Откройте  → Системные настройки → Сеть → Wi-Fi → Подробнее → Прокси.",
      "Включите «Веб-прокси (HTTP)» и «Защищённый веб-прокси (HTTPS)». В обоих разделах укажите сервер и порт, показанные телефоном. Сервер вводится без http://; порт — только цифры.",
      "Нажмите OK и примените изменения, если macOS предлагает это. Сертификаты устанавливать не нужно.",
    ],
    linux: [
      "В GNOME откройте Настройки → Сеть → Сетевой прокси → Вручную. Названия пунктов в KDE и других окружениях отличаются.",
      "В полях HTTP-прокси и HTTPS-прокси укажите одинаковые сервер и порт с телефона. Сервер вводится без http://; порт — только цифры. Сохраните настройки.",
      "Если браузер не использует системный прокси, задайте эти параметры в его настройках сети. Поддержка зависит от браузера и окружения Linux.",
    ],
  },
  proxyAfter: [
    "Откройте обычный сайт в браузере. Если телефон предлагает «Проверить подключение», выполните проверку. Проверка браузера не подтверждает маршрут других приложений.",
    "После завершения раздачи восстановите прежние настройки прокси. Если раньше прокси не было — отключите добавленные HTTP/HTTPS-прокси. Они могут продолжать действовать при смене Wi-Fi.",
  ],
  proxyTroubleshooting: "Не открывается страница: проверьте Wi-Fi, действующий адрес и порт телефона, работу VPN владельца. После перезапуска точки доступа адрес может измениться. Для игр и приложений, игнорирующих прокси, используйте гостевой режим Levik.",
};

const english: typeof russian = {
  connected: "Internet through a phone", connecting: "Connecting to the phone…", expired: "Access has expired",
  blocked: "Connection to the phone was lost", title: "Use a phone for internet access", phone: "Phone", until: "access until",
  protected: "Traffic for this connection goes through the host's phone and VPN. If you lose the connection, Levik's system protection prevents automatic fallback to your regular internet connection while that protection is active.",
  reconnect: "Check Wi-Fi and the phone's hotspot before reconnecting. Ending guest mode disconnects the guest tunnel and removes its network restrictions.",
  retry: "Try connecting again", stop: "End guest mode",
  intro: "Connect through an Android phone running Levik VPN. The phone doesn't need root access.",
  steps: [
    "On the Android phone, turn on Levik VPN and the hotspot, then choose Share VPN → Through Levik.",
    "Connect this computer to the phone's Wi-Fi. Keep the phone nearby and leave its hotspot on.",
    "Copy the guest invitation on the phone. Share it privately with this computer or save it in a text file.",
    "Paste the invitation below or choose the file. Select Connect through phone and approve the system permission prompt if it appears.",
    "Wait for Internet through a phone to appear. You don't need an account or a separate subscription on this computer.",
  ],
  invite: "Guest invitation", warning: "Anyone with this invitation gets temporary access. Keep it private. You'll need a new invitation when the host stops sharing or access expires.",
  connect: "Connect through phone", file: "Choose invitation file", back: "Back",
  proxyTitle: "Connect without guest mode by setting up a manual proxy",
  proxyIntro: "This works for browsers and apps that support proxies. It does not automatically protect the whole computer.",
  proxyBefore: [
    "On the phone, choose Share VPN → Without the app. Turn on the hotspot and connect the computer to its Wi-Fi.",
    "Save your previous proxy settings or take a screenshot. Keep any work proxy address or PAC URL.",
  ],
  proxy: {
    macos: [
      "Open Apple menu → System Settings → Network → Wi-Fi → Details → Proxies.",
      "Turn on Web Proxy (HTTP) and Secure Web Proxy (HTTPS). Enter the server and port shown on the phone in both sections. Omit http:// from the server and use only digits for the port.",
      "Click OK and apply the changes if macOS prompts you. You don't need to install certificates.",
    ],
    linux: [
      "In GNOME, open Settings → Network → Network Proxy → Manual. KDE and other desktop environments use different labels.",
      "Use the server and port shown on the phone for both HTTP Proxy and HTTPS Proxy. Omit http:// from the server and use only digits for the port. Save the settings.",
      "If your browser ignores the system proxy, set the same values in its network settings. Support varies by browser and Linux desktop environment.",
    ],
  },
  proxyAfter: [
    "Open a website in your browser. If the phone offers a connection test, run it. A browser test doesn't verify the route for other apps.",
    "Restore your previous proxy settings when you finish. If you didn't use a proxy before, turn off the HTTP and HTTPS proxies you added. They may stay active when you change Wi-Fi networks.",
  ],
  proxyTroubleshooting: "If pages won't open, check Wi-Fi, the phone's current address and port, and the host's VPN. The phone's address may change if the hotspot restarts. Use Levik guest mode for games and other apps that ignore proxies.",
};

export function renderGuestScreen(root: HTMLElement, snapshot: Pick<AppSnapshot, "guest" | "busy" | "statusDetail">, platform: "macos" | "linux", run: Action, close: () => void, locale: DesktopLocale = "ru"): void {
  const guest = snapshot.guest;
  const busy = snapshot.busy;
  const copy = locale === "en" ? english : russian;
  const expiry = guest ? new Date(guest.expiresAt).toLocaleTimeString(locale === "en" ? "en-US" : "ru-RU", { hour: "2-digit", minute: "2-digit" }) : "";
  const title = guest ? copy[guest.phase] : copy.title;
  const proxySteps = [...copy.proxyBefore, ...copy.proxy[platform], ...copy.proxyAfter];
  root.innerHTML = `<main class="login guest-page"><section class="card guest-card">
    <h1>${title}</h1>
    ${guest ? `<p>${copy.phone}: <strong>${escape(guest.name)}</strong> · ${copy.until} ${escape(expiry)}</p>
      <p role="status">${escape(snapshot.statusDetail ?? "")}</p>
      <p>${guest.phase === "connected" ? copy.protected : copy.reconnect}</p>
      ${guest.phase === "blocked" ? `<button class="button primary" id="guest-retry" ${busy ? "disabled" : ""}>${copy.retry}</button>` : ""}
      <button class="button" id="guest-stop" ${busy ? "disabled" : ""}>${copy.stop}</button>` : `
      <p>${copy.intro}</p>
      <ol class="guest-steps">${copy.steps.map((step) => `<li>${escape(step)}</li>`).join("")}</ol>
      <label class="guest-input-label" for="guest-invite">${copy.invite}</label>
      <textarea id="guest-invite" class="guest-invite" rows="3" maxlength="2200" spellcheck="false" autocomplete="off" placeholder="levik-share://v1/…" ${busy ? "disabled" : ""}></textarea>
      <p class="guest-hint">${copy.warning}</p>
      <div class="guest-actions"><button class="button primary" id="guest-connect" ${busy ? "disabled" : ""}>${copy.connect}</button>
      <button class="button" id="guest-file" ${busy ? "disabled" : ""}>${copy.file}</button>
      <button class="button" id="guest-back" ${busy ? "disabled" : ""}>${copy.back}</button></div>`}
    <details class="guest-proxy-help"><summary>${copy.proxyTitle}</summary>
      <p>${copy.proxyIntro}</p>
      <ol class="guest-steps">${proxySteps.map((step) => `<li>${escape(step)}</li>`).join("\n      ")}</ol>
      <p>${copy.proxyTroubleshooting}</p>
    </details></section></main>`;
  root.querySelector<HTMLButtonElement>("#guest-back")?.addEventListener("click", close);
  root.querySelector<HTMLButtonElement>("#guest-retry")?.addEventListener("click", () => void run(() => window.levik.connect()));
  root.querySelector<HTMLButtonElement>("#guest-stop")?.addEventListener("click", () => void run(async () => { await window.levik.disconnectGuest(); close(); }));
  root.querySelector<HTMLButtonElement>("#guest-connect")?.addEventListener("click", () => {
    const input = root.querySelector<HTMLTextAreaElement>("#guest-invite");
    const invite = input?.value.trim() ?? "";
    if (!invite) { input?.focus(); return; }
    if (input) input.value = "";
    void run(() => window.levik.connectGuest(invite));
  });
  root.querySelector<HTMLButtonElement>("#guest-file")?.addEventListener("click", () => void run(() => window.levik.importGuestInvite()));
}

function escape(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}
