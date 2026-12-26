import type { DesktopLocale } from "../shared/locale";
import { ipTotal, isPaymentMethod, type PersonalIp, type PersonalMethod, type PersonalOrder } from "../shared/personalIp";
import { glyph } from "./glyph";

interface Subscription {
  uuid: string;
  personalIp?: PersonalIp;
}
interface Actions {
  refreshAccount(): Promise<void>;
  personalPaymentMethods(): Promise<PersonalMethod[]>;
  payPersonalIp(order: PersonalOrder): Promise<void>;
  openCabinet(target: "/dashboard/rules" | "/dashboard/orders" | "/dashboard/support"): Promise<void>;
}

function countryLabel(code: string, locale: DesktopLocale): string {
  const short: Record<string, string> = locale === "ru"
    ? { US: "США", HK: "Гонконг", KR: "Южная Корея" } : { US: "USA", HK: "Hong Kong" };
  const title = short[code] ?? new Intl.DisplayNames([locale], { type: "region" }).of(code);
  return `<img alt="" width="24" height="18" src="./art/isp/${code}.svg">${title}`;
}

export class PersonalIpPanel {
  private form?: {
    id: string;
    country: string;
    method: PersonalOrder["paymentMethodId"];
    choosing: boolean;
    methods: PersonalMethod[] | null;
  };
  private pending = false;
  private checkOrders = "";

  render(item: Subscription, locale: DesktopLocale): string {
    const ip = item.personalIp;
    if (!ip || !/^[a-f0-9-]+$/i.test(item.uuid)) return "";
    const t = (ru: string, en: string) => locale === "ru" ? ru : en;
    const form = this.form?.id === item.uuid ? this.form : undefined;
    const active = ip.state === "active";
    const waiting = ip.state === "waiting";
    const activationNote = t("Активируем IP в течение 24 часов после оплаты. Сообщим, когда адрес будет готов.",
      "We’ll activate your IP within 24 hours of payment and notify you when it’s ready.");
    const paidNote = ip.address
      ? t("Оплата получена. Сообщим, когда продлим адрес.", "Payment received. We’ll notify you when your IP is renewed.")
      : t("Оплата получена. Активируем IP в течение 24 часов.", "Payment received. We’ll activate your IP within 24 hours.");
    const sell = !ip.refundPending && (active || ip.state === "available");
    const country = active ? ip.country : form && ip.countries.includes(form.country) ? form.country : "";
    const date = (value: string | number) => new Date(value).toLocaleString(locale, {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
    });
    const usage = ip.usage;
    const gb = (bytes: number) => (bytes / 1e9).toLocaleString(locale, { maximumFractionDigits: 2 });
    const meter = (label: string, value: string, used: number, max: number) =>
      `<label class="pip-meter"><span>${label}<b>${value}</b></span><progress class="${used >= .8 * max ? "high" : ""}" max="${max}" value="${Math.min(max, used)}"></progress></label>`;
    const button = (action: string, label: string, extra = "", style = "compact") =>
      `<button type="button" class="button ${style}" data-ip-action="${action}" ${extra}>${label}</button>`;
    const status = ip.refundPending ? t("Ожидаем возврат", "Refund requested")
      : waiting ? (ip.address ? t("Продлеваем", "Renewing") : t("Подключаем", "Activating"))
      : active ? t("Активен", "Active") : ip.state === "suspended" ? t("Приостановлен", "Paused") : "ISP";
    const selected = form?.methods?.find(m => m.id === form.method);
    const price = `${ipTotal(ip.priceRub, selected)} ₽ · ${t("30 дней", "30 days")}`;
    return `<section class="pn-box pip" data-ip-id="${item.uuid}">
      <header><span class="pip-icon">${glyph("globe", 23)}</span><h2>${t("Выделенный IP", "Dedicated IP")}</h2>
        <span class="pip-badge" role="status">${status}</span>
        ${button("refresh", glyph("refresh", 17), `aria-label="${t("Обновить статус", "Refresh status")}"`, "pip-refresh")}</header>
      ${ip.address ? `<div class="pip-address">
        ${button("copy", `${ip.address} <small>${t("Копировать", "Copy")}</small>`)}
        <span>${ip.country ? countryLabel(ip.country, locale) : ""} · ISP</span>
        ${ip.until ? `<small>${t("До", "Until")} ${date(ip.until)}</small>` : ""}
      </div>` : `<p>${t("Резидентский IP выдаёт интернет-провайдер (ISP). Адрес только ваш. Выберите сайты, которые будут видеть его даже при смене сервера VPN.", "A residential IP from an internet provider (ISP), reserved for you. Choose which sites see this address on any VPN server.")}</p>`}
      ${usage ? `<div class="pip-stats">
        ${meter(t("Трафик", "Traffic"), `${gb(usage.usedBytes)} / ${gb(usage.limitBytes)} ${t("ГБ", "GB")}`, usage.usedBytes, usage.limitBytes)}
        ${meter(t("Соединения", "Connections"), `${usage.connections} / ${usage.connectionLimit}`, usage.connections, usage.connectionLimit)}
        <small>${t("Обновлено", "Updated")} ${date(usage.sampled * 1000)}<br>${t("Сброс лимита", "Resets")} ${date(usage.resetAt * 1000)}</small>
        ${usage.usedBytes >= usage.limitBytes ? `<strong>${t("Лимит IP исчерпан. Обычный VPN доступен.", "IP quota used up. Regular VPN remains available.")}</strong>` : ""}
      </div>` : `<small>${t("100 ГБ на 30 дней · До 100 соединений · TCP", "100 GB per 30 days · Up to 100 connections · TCP")}</small>`}
      ${ip.address && ip.state !== "suspended" ? button("rules", glyph("split", 17) + t("Маршруты сайтов", "Website routes")) : ""}
      ${ip.refundPending || ip.state === "suspended" ? `${ip.refundPending ? `<p>${t("Заявка на возврат принята. Повторно платить не нужно.", "Refund requested. No further payment is needed.")}</p>` : ""}
        ${button("support", t("Написать в поддержку", "Contact support"))}`
        : waiting ? `<p>${ip.country && !ip.address ? countryLabel(ip.country, locale) : ""} ${paidNote}</p>` : ""}
      ${this.checkOrders === item.uuid && sell ? `<p role="status">${t("Перед повторной оплатой проверьте заказ.", "Check your order before paying again.")}</p>` : ""}
      ${waiting || this.checkOrders === item.uuid ? button("orders", t("Мои заказы", "My orders")) : ""}
      ${!sell ? "" : !form ? button("open", `${active ? t("Продлить", "Renew") : t("Подключить", "Get IP")} · ${price}`, "", "primary")
        : `<div class="pip-form">
          <div class="pip-row"><b>${active ? t("Продлить этот IP", "Renew this IP") : t("Страна прокси", "Proxy country")}</b>
            ${button("close", t("Отмена", "Cancel"))}</div>
          ${active ? "" : `<small>${t("Сайты увидят IP этой страны. Ваш сервер VPN останется прежним.", "Sites will see this country. Your VPN server stays the same.")}</small>
            ${country ? button("choose", countryLabel(country, locale) + glyph("down", 16), `aria-expanded="${form.choosing}"`) : ""}
            ${form.choosing || !country ? `<div class="pip-grid">${ip.countries.map(code =>
              button("country", countryLabel(code, locale), `data-region="${code}" aria-pressed="${country === code}"`)).join("")}</div>` : ""}`}
          ${!country || (!active && form.choosing) ? "" : !form.methods
            ? `<small role="status">${t("Получаем способы оплаты…", "Loading payment methods…")}</small>`
            : !form.methods.length ? `<p>${t("Оплата временно недоступна", "Payments are unavailable")}</p>${button("open", t("Повторить", "Retry"))}`
            : `<b>${t("Способ оплаты", "Payment method")}</b>
            <div class="pip-methods">${form.methods.map(method => {
              const { id, feePercent, title } = method;
              const defaults = { sbp: t("СБП", "SBP"), card: t("Банковская карта", "Bank card"),
                sbp_backup: t("СБП · резервный", "SBP · backup"), crypto: t("Криптовалюта", "Crypto") };
              const name = (title || defaults[id]).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
              const suffix = method.fixedTotal ? ` · ${ipTotal(ip.priceRub, method)} ₽` : feePercent ? ` · +${feePercent}%` : "";
              return button(id, (form.method === id ? glyph("check", 16) : "") + name + suffix,
                `aria-pressed="${form.method === id}"`);
            }).join("")}</div>
            <small>${active ? t("Продлим тот же адрес после оплаты.", "We’ll renew the same IP after payment.") : activationNote}</small>
            ${button("pay", this.pending ? t("Готовим оплату…", "Preparing checkout…") : t("Перейти к оплате", "Continue to payment") + " · " + price, this.pending ? "disabled" : "", "primary")}`}
        </div>`}
    </section>`;
  }

  async act(data: DOMStringMap, item: Subscription, api: Actions, render: () => void, copied: () => void): Promise<void> {
    const ip = item.personalIp;
    if (!ip || this.pending) return;
    const id = item.uuid;
    const action = data.ipAction;
    const form = this.form;
    switch (action) {
      case "rules": return api.openCabinet("/dashboard/rules");
      case "support": return api.openCabinet("/dashboard/support");
      case "orders": return api.openCabinet("/dashboard/orders");
      case "refresh": return api.refreshAccount();
      case "copy":
        if (ip.address) {
          await navigator.clipboard.writeText(ip.address);
          copied();
        }
        return;
      case "open": {
        const country = ip.country ?? (form?.id === id ? form.country : "");
        this.form = { id, country, method: "sbp", choosing: !country, methods: null };
        const target = this.form;
        render();
        const methods = await api.personalPaymentMethods().catch(() => []);
        if (target !== this.form) return;
        target.methods = methods;
        target.method = methods[0]?.id ?? "sbp";
        break;
      }
      case "close": delete this.form; break;
      default:
        if (!form || form.id !== id) return;
        if (action === "country" && data.region && ip.countries.includes(data.region)) {
          form.country = data.region;
          form.choosing = false;
        } else if (action === "choose") form.choosing = !form.choosing;
        else if (isPaymentMethod(action) && form.methods?.some(m => m.id === action)) form.method = action;
        else if (action === "pay" && form.methods?.some(m => m.id === form.method) && form.country) {
          this.pending = true;
          render();
          try {
            const selected = form.methods.find(m => m.id === form.method);
            await api.payPersonalIp({
              ...(selected?.fixedTotal && { expectedAmountRub: ipTotal(ip.priceRub, selected) }), subscriptionId: id, country: form.country, paymentMethodId: form.method,
              kind: ip.state === "active" ? "personal_renew" : "personal_ip" });
          } finally {
            this.pending = false;
            this.checkOrders = id;
            delete this.form;
            render();
          }
          return;
        }
    }
    render();
  }
}
