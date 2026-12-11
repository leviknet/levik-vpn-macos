import type { DesktopLocale } from "../shared/locale";
import type { DiagnosisAction, DiagnosisSummary } from "../shared/contracts";
import { CHECK_SITES, isKnownSite, publicHostname, type SiteRequest, type SiteTrialAction } from "../shared/serviceCheck";
import { desktopMessages } from "./locale";

type HelpTarget = "/dashboard/devices" | "/dashboard/subscriptions" | "/dashboard/plans" | "/dashboard/rules" | "/dashboard/support";
type HelpApi = {
  diagnose(site?: SiteRequest): Promise<DiagnosisSummary>;
  cancelDiagnosis(): Promise<void>;
  serviceTrial(action: SiteTrialAction, id: string): Promise<DiagnosisSummary>;
  applyDiagnosisAction(action: DiagnosisAction): Promise<DiagnosisSummary | void>;
  createSupportReport(includeLog: boolean): Promise<string>;
  openCabinet(target: HelpTarget): Promise<void>;
  refreshAccount(): Promise<void>;
  openExternal(url: string): Promise<void>;
};
type HelpContext = {
  version: string;
  expired: boolean;
  full: boolean;
  limited: boolean;
  canRetry: boolean;
};

function escape(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** The same help dialog and single active request on all desktop platforms. */
export class DesktopHelp {
  private request = 0;
  private active = false;
  private working = false;
  private creating = false;
  private includeLog = false;
  private report: string | null = null;
  private result: DiagnosisSummary | null = null;
  private target = "";
  private host = "";
  private feedback = "";
  private returnAction: "check" | "access" | null = null;

  constructor(
    private readonly api: HelpApi, private readonly locale: () => DesktopLocale,
    private readonly render: () => void, private readonly chat: string,
  ) {}

  private t(ru: string, en: string): string { return this.locale() === "en" ? en : ru; }

  open(): void {
    if (this.active) return;
    this.active = true;
    void this.check();
  }

  close(signOut = false): void {
    if (!this.active || this.creating && !signOut) return;
    if (this.working) void this.api.cancelDiagnosis().catch(() => {});
    ++this.request;
    this.active = this.working = this.creating = this.includeLog = false;
    this.target = this.host = this.feedback = "";
    this.returnAction = this.report = this.result = null;
    if (!signOut) this.render();
  }

  private async check(action?: DiagnosisAction | "refresh"): Promise<void> {
    if (!this.active || this.working || this.creating) return;
    let site: SiteRequest | undefined;
    if (this.target === "custom") {
      const host = publicHostname(this.host.trim());
      if (!host) {
        this.feedback = this.t("Введите домен без пути и порта, например example.org.", "Enter a domain without a path or port, such as example.org.");
        this.render();
        return;
      }
      site = { site: "custom", host };
    } else if (isKnownSite(this.target)) site = { site: this.target };
    const id = ++this.request;
    this.feedback = "";
    this.working = true;
    this.result = null;
    this.render();
    try {
      if (action === "refresh") await this.api.refreshAccount();
      const repaired = action && action !== "refresh" ? await this.api.applyDiagnosisAction(action) : undefined;
      if (id !== this.request) return;
      if (action === "networkSettings") this.returnAction = "check";
      else {
        const summary = repaired ?? await this.api.diagnose(site);
        if (id === this.request) {
          this.result = summary;
          if (summary.trial) this.target = summary.trial.site;
        }
      }
    } catch {
      if (id === this.request) this.feedback = desktopMessages(this.locale()).support.checkFailed;
    } finally {
      if (id === this.request) { this.working = false; this.render(); }
    }
  }

  private async tryRoute(action: SiteTrialAction): Promise<void> {
    const trial = this.result?.trial;
    if (!trial || this.working || this.creating) return;
    const request = ++this.request;
    this.working = true;
    this.feedback = "";
    this.render();
    try {
      const result = await this.api.serviceTrial(action, trial.id);
      if (request === this.request) this.result = result;
    } catch {
      if (request === this.request) this.feedback = this.t(
        "Не удалось подтвердить результат. Проверьте правила в кабинете.",
        "Could not confirm the result. Review your site rules on the website.");
    } finally {
      if (request === this.request) { this.working = false; this.render(); }
    }
  }

  async returnToApp(): Promise<void> {
    const action = this.returnAction;
    this.returnAction = null;
    if (action && !this.report) await this.check(action === "access" ? "refresh" : undefined);
  }

  private async openPage(target: HelpTarget | "chat"): Promise<void> {
    const id = this.request;
    if (target !== "chat" && target !== "/dashboard/support") this.returnAction = target === "/dashboard/rules" ? "check" : "access";
    try {
      if (target === "chat") await this.api.openExternal(this.chat);
      else await this.api.openCabinet(target);
    } catch {
      if (id !== this.request) return;
      this.returnAction = null;
      this.feedback = this.t("Не удалось открыть страницу. Попробуйте другой способ связи.", "Could not open the page. Try the other support channel.");
      this.render();
    }
  }

  private async create(): Promise<void> {
    if (this.creating || this.working || this.report) return;
    this.creating = true;
    this.feedback = "";
    const id = ++this.request;
    this.render();
    try {
      const url = await this.api.createSupportReport(this.includeLog);
      if (id === this.request) this.report = url;
    } catch {
      if (id === this.request) this.feedback = this.t("Не удалось создать отчёт. Повторите или напишите без него.", "Could not create the report. Try again or contact support without it.");
    } finally {
      if (id === this.request) { this.creating = false; this.render(); }
    }
  }

  private async copyLink(): Promise<void> {
    const url = this.report;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      if (url === this.report) this.feedback = this.t("Ссылка скопирована.", "Link copied.");
    } catch {
      if (url === this.report) this.feedback = this.t("Выделите ссылку и скопируйте вручную.", "Select the link and copy it manually.");
    }
    if (url === this.report) this.render();
  }

  markup(context: HelpContext): string {
    if (!this.active) return "";
    const t = (ru: string, en: string) => this.t(ru, en);
    const copy = desktopMessages(this.locale());
    const body = copy.support;
    const result = this.result;
    const busy = this.working || this.creating;
    const trial = result?.trial;
    const awaitingChoice = trial && trial.state !== "offer";
    const button = (id: string, text: string, primary = false) =>
      `<button type="button" class="button compact${primary ? " primary" : ""}" id="${id}" ${busy ? "disabled" : ""}>${escape(text)}</button>`;
    const options = [["", t("Общая проверка", "Connection check")],
      ...Object.entries(CHECK_SITES).map(([id, site]) => [id, site.name]), ["custom", t("Другой сайт", "Other website")]]
      .map(([id, name]) => `<option value="${id}" ${id === this.target ? "selected" : ""}>${name}</option>`).join("");
    const destination = trial && new Intl.DisplayNames([this.locale()], { type: "region" }).of(trial.country);
    const trialActions = !trial || this.working ? "" : `<p class="support-dialog-text">${CHECK_SITES[trial.site].name} · ${escape(destination ?? trial.country)}</p>
      ${trial.state === "offer" ? `
        <p class="support-dialog-text">${t("Пробное правило сохранится в аккаунте только для этого компьютера. VPN может ненадолго переподключиться. Если проверка не пройдёт, попробуем вернуть прежнее правило.", "A trial rule will sync to your account for this computer only. The VPN may briefly reconnect. If the check fails, we’ll try to restore the previous rule.")}</p>
        ${button("site-try", t("Применить и проверить", "Apply and check"), true)}`
        : `<p class="support-dialog-text">${t("Выберите, как поступить с правилом. Отмена доступна в этом приложении 30 минут. Позже изменить правило можно в кабинете.", "Choose what to do with the rule. Undo is available in the app for 30 minutes. Later, edit the rule on the website.")}</p>
        <div class="toolbar">
          ${trial.state === "verified" ? button("site-keep", t("Оставить", "Keep"), true) : button("site-verify", t("Проверить применение", "Verify rule"))}
          ${button("site-undo", t("Вернуть как было", "Restore previous rule"))}
        </div>`}`;
    const check = `<section class="diagnosis" aria-live="polite" aria-busy="${this.working}">
      <div class="diagnosis-body">
        <p class="diagnosis-text">${this.working ? body.checking : result ? escape(result.text) : t("Повторите проверку.", "Run the check again.")}</p>
        ${result?.route ? `<p class="support-dialog-text">${escape(result.route)}</p>` : ""}
        ${trialActions}
        ${result?.action === "bestServer" ? `<p class="support-dialog-text">${t("Проверим другой сервер на этом компьютере. Сохранённый выбор останется прежним.", "Try another server on this computer without changing your saved choice.")}</p>` : ""}
        ${result?.action && result.action !== "support" && result.actionLabel ? button("diagnosis-action", result.actionLabel, true) : ""}
        ${result?.verdict === "SITE_AVAILABLE" ? `<div class="toolbar">${button("site-ok", t("Заработало", "It works"))}${button("site-failed", t("Не помогло", "Still not working"))}</div>` : ""}
        ${context.expired ? button("diagnosis-renew", body.renew) : ""}
        ${context.full ? button("diagnosis-devices", body.freeSlot) : ""}
        ${context.limited ? button("diagnosis-data", t("Пакеты трафика", "Data packs")) : ""}
        ${context.canRetry ? button("diagnosis-refresh", t("Обновить подписки и профиль", "Refresh subscriptions and profile")) : ""}
      </div>
    </section>
    <div class="check-target">
      <label for="diagnosis-target">${t("Что проверить на этом компьютере?", "What should we check on this computer?")}</label>
      <select id="diagnosis-target" ${busy || awaitingChoice ? "disabled" : ""}>${options}</select>
      ${this.target === "custom" ? `<input class="support-link" id="diagnosis-host" aria-label="${t("Домен", "Domain")}" placeholder="example.org" maxlength="253" value="${escape(this.host)}" autocomplete="off" spellcheck="false" ${busy ? "disabled" : ""}>
        <small>${t("Проверим на компьютере. Домен не войдёт в отчёт.", "Checked locally. The domain stays out of the report.")}</small>` : ""}
      ${awaitingChoice ? "" : button("diagnosis-recheck", result ? body.recheck : t("Проверить", "Check"))}
      ${this.target && result && !["SITE_OUTAGE", "SITE_LIMITED"].includes(result.verdict) ? `<small>${t("В кабинете выберите этот компьютер и нужный сервис. Сохранённое правило синхронизируется с аккаунтом. После применения повторите проверку.", "In your account choose this computer and service. Saved rules sync with your account. Recheck after the rule applies.")}</small>
        ${button("diagnosis-rules", t("Открыть правила", "Open site rules"))}` : ""}
    </div>`;
    const report = this.report
      ? `<p class="support-dialog-text">${t("Скопируйте ссылку и вставьте её в новое обращение или ответ. Отчёт ещё не отправлен.", "Copy the link and paste it into a new ticket or reply. The report has not been sent.")}</p>
        <label class="support-link-label" for="support-link">${body.link}</label>
        <div class="support-link-row"><input class="support-link" id="support-link" readonly value="${escape(this.report)}"/>${button("copy-support-link", body.copy)}</div>`
      : `<p class="support-dialog-text">Levik VPN ${escape(context.version)} · ${t("В отчёте будут платформа, версия, состояние VPN и результат проверки.", "The report includes platform, version, VPN status and the check result.")}</p>
        <label class="log-opt-in"><input type="checkbox" id="support-log" ${this.includeLog ? "checked" : ""} ${busy ? "disabled" : ""}>${t("Добавить настройки подключения и очищенный журнал", "Include connection settings and redacted log")}</label>
        <p class="support-dialog-text">${body.privacy}</p>${button("create-support-report", this.creating ? body.building : body.create)}`;
    return `<div class="dialog-backdrop" id="support-dialog-backdrop">
      <section class="process-dialog support-dialog card" role="dialog" aria-modal="true" aria-labelledby="support-dialog-title">
        <header class="dialog-header"><h2 id="support-dialog-title">${body.title}</h2>
          <button class="button icon-button" id="close-support-dialog" aria-label="${copy.settings.close}" ${this.creating ? "disabled" : ""}>×</button></header>
        <div class="support-dialog-body">${this.report ? "" : check}${report}
          <div class="support-dialog-text" role="status">${escape(this.feedback)}</div></div>
        <footer class="dialog-actions">
          <button type="button" class="button compact" id="open-support-chat">${t("Открыть Telegram", "Open Telegram")}</button>
          <button type="button" class="button primary compact" id="support-cabinet">${t("Написать в личном кабинете", "Contact support on the website")}</button>
        </footer>
      </section>
    </div>`;
  }

  bind(signal: AbortSignal): void {
    const click = (id: string, handler: () => void) => document.getElementById(id)?.addEventListener("click", handler, { signal });
    click("support-button", () => this.open());
    click("home-diagnosis-button", () => this.open());
    if (!this.active) return;
    click("close-support-dialog", () => this.close());
    document.getElementById("support-dialog-backdrop")?.addEventListener("click", (event) => {
      if (event.target === event.currentTarget) this.close();
    }, { signal });
    click("diagnosis-action", () => {
      const action = this.result?.action;
      if (!action) return;
      if (action === "servers") {
        this.close();
        void this.api.applyDiagnosisAction(action).catch(() => {});
      } else void this.check(action === "retry" ? undefined : action);
    });
    click("diagnosis-refresh", () => void this.check("refresh"));
    click("site-try", () => void this.tryRoute("apply"));
    click("site-keep", () => void this.tryRoute("keep"));
    click("site-verify", () => void this.tryRoute("verify"));
    click("site-undo", () => void this.tryRoute("undo"));
    click("diagnosis-recheck", () => void this.check());
    click("diagnosis-devices", () => void this.openPage("/dashboard/devices"));
    click("diagnosis-renew", () => void this.openPage("/dashboard/subscriptions"));
    click("diagnosis-data", () => void this.openPage("/dashboard/plans"));
    click("diagnosis-rules", () => void this.openPage("/dashboard/rules"));
    click("site-ok", () => this.close());
    click("site-failed", () => {
      this.feedback = this.t("Проверьте правила или обратитесь в поддержку.", "Check your rules or contact support.");
      this.render();
    });
    click("open-support-chat", () => void this.openPage("chat"));
    click("support-cabinet", () => void this.openPage("/dashboard/support"));
    click("create-support-report", () => void this.create());
    click("copy-support-link", () => void this.copyLink());
    document.getElementById("support-log")?.addEventListener("change", (event) => {
      if (event.target instanceof HTMLInputElement) this.includeLog = event.target.checked;
    }, { signal });
    document.getElementById("diagnosis-target")?.addEventListener("change", (event) => {
      if (!(event.target instanceof HTMLSelectElement)) return;
      this.target = event.target.value;
      this.host = this.feedback = "";
      this.result = null;
      this.render();
      if (this.target !== "custom") void this.check();
    }, { signal });
    document.getElementById("diagnosis-host")?.addEventListener("input", (event) => {
      if (event.target instanceof HTMLInputElement) this.host = event.target.value;
    }, { signal });
    document.getElementById("support-link")?.addEventListener("focus", (event) => {
      if (event.target instanceof HTMLInputElement) event.target.select();
    }, { signal });
  }
}
