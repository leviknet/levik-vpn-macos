import type { HotSwitchSnapshot } from "../shared/hotSwitch";
import type { DesktopLocale } from "../shared/locale";
import { glyph } from "./glyph";
import { desktopMessages } from "./locale";
import { countrySwitchLabel, hotSwitchMessages, renderHotSwitchNotice, serverSwitchLabel } from "./serverSwitchUi";

interface NodeView {
  id: string;
  label: string;
  latency: number | null | undefined;
  favorite: boolean;
  maintenance: string;
  load: { level: "free" | "busy" | "full"; text: string } | null;
  protocol: string;
  variants: { id: string; name: string; protocol: string }[];
}

interface CountryView {
  code: string;
  title: string;
  aliases: (string | null)[];
  flag: string;
  nodes: NodeView[];
}

interface ServerView {
  snapshot: HotSwitchSnapshot;
  locale: DesktopLocale;
  countries: CountryView[];
  automatic: boolean;
  automaticName: string | null;
  manualId: string | null;
  automaticLatency: string;
  advanced: boolean;
  unlimitedId: string | null;
  searchIcon: string;
  escape: (text: string) => string;
}

const labels = {
  ru: {
    all: "Все", favorites: "Избранные", fastest: "Быстрые", countries: "Страны",
    query: "Страна или город", automatic: "Автовыбор лучшего сервера", now: "Сейчас",
    choose: "Выберите сервер для подключения.", best: "Выбрать лучший сервер", back: "К списку стран",
    noFavorites: "Здесь появятся серверы, которые вы отметите звёздочкой.",
  },
  en: {
    all: "All", favorites: "Favorites", fastest: "Fastest", countries: "Countries",
    query: "Country or city", automatic: "Choose the best server automatically", now: "Current",
    choose: "Choose a server to connect to.", best: "Choose the best server", back: "Back to countries",
    noFavorites: "Star a server to see it here.",
  },
};

const filters = ["all", "favorites", "fastest"] as const;
type Filter = typeof filters[number];
type Messages = ReturnType<typeof desktopMessages>["servers"];

function rank(node: NodeView): number {
  return node.maintenance ? Infinity : node.latency ?? Infinity;
}

function checkMark(checked: boolean): string {
  return `<span aria-hidden="true" class="catalog-check${checked ? " checked" : ""}">${checked ? glyph("check", 15) : ""}</span>`;
}

function ping(value: NodeView["latency"], messages: Messages): string {
  if (typeof value !== "number") {
    const label = value === null ? messages.noResponse : messages.unmeasured;
    return `<span class="catalog-ping unknown" aria-label="${label}" title="${label}">${value === null ? label : "—"}</span>`;
  }
  const tone = value < 140 ? "good" : value < 250 ? "fair" : "slow";
  return `<span class="catalog-ping ${tone}">${glyph("signal", 19)}${messages.latency(value)}</span>`;
}

function favorite(node: NodeView, view: ServerView, messages: Messages): string {
  const title = view.escape(`${node.favorite ? messages.removeFavorite : messages.addFavorite} · ${node.label}`);
  const ids = node.variants.map((variant) => variant.id).join(",");
  return `<button class="favorite-button${node.favorite ? " active" : ""}" data-favorite-server-id="${view.escape(node.id)}"
    data-favorite-group-ids="${view.escape(ids)}" aria-label="${title}" title="${title}" aria-pressed="${node.favorite}">${glyph("star", 19)}</button>`;
}

function protocols(node: NodeView, view: ServerView, name: string, messages: Messages): string {
  if (!view.advanced || node.variants.length < 2) return "";
  const { snapshot, locale, escape } = view;
  return `<div class="protocol-switch" role="radiogroup" aria-label="${messages.protocol} ${escape(name)}">${node.variants.map((variant) => {
    const hint = serverSwitchLabel(snapshot, variant.id, locale);
    return `<button class="protocol-option" role="radio" aria-checked="${variant.id === node.id}" data-server-id="${escape(variant.id)}">
      ${escape(variant.protocol)}${hint ? `<span>${escape(hint)}</span>` : ""}</button>`;
  }).join("")}</div>`;
}

function nodeRow(node: NodeView, country: CountryView, view: ServerView, messages: Messages): string {
  const { snapshot, locale, escape } = view;
  const manual = node.id === view.manualId;
  const live = snapshot.status === "connected" && snapshot.hotSwitch?.phase !== "uncertain" && snapshot.selectedServerId === node.id;
  const name = country.title === node.label ? node.label : `${country.title}, ${node.label}`;
  const maintenance = node.maintenance ? `, ${node.maintenance.toLocaleLowerCase(locale)}` : "";
  const hint = serverSwitchLabel(snapshot, node.id, locale);
  const title = escape(`${messages.choose} ${name}${maintenance}${hint ? ", " + hint : ""}`);
  const status = [
    live ? `<span class="catalog-live">${labels[locale].now}${view.automatic ? " · Smart Auto" : ""}</span>` : "",
    view.advanced ? escape(node.protocol) : "",
    node.maintenance ? `<span class="server-maintenance">${escape(node.maintenance)}</span>`
      : !live && node.load ? `<span class="server-load ${node.load.level}">${escape(node.load.text)}</span>` : "",
    hint ? `<span class="server-switch-label">${escape(hint)}</span>` : "",
  ].filter(Boolean).join(" · ");
  return `<div class="catalog-node">
    <button class="server-select" data-server-id="${escape(node.id)}" aria-pressed="${manual}" aria-label="${title}">
      <span class="catalog-copy"><strong>${escape(node.label)}</strong>${status ? `<small>${status}</small>` : ""}</span>
      ${ping(node.latency, messages)}${checkMark(live || manual)}
    </button>
    ${country.nodes.length > 1 ? favorite(node, view, messages) : ""}
    ${protocols(node, view, name, messages)}
  </div>`;
}

function countryMarkup(country: CountryView, index: number, view: ServerView, messages: Messages) {
  const { snapshot, locale, escape } = view;
  const text = labels[locale];
  const key = country.code || `entry-${index}`;
  const active = country.nodes.find((node) => node.id === snapshot.selectedServerId && snapshot.hotSwitch?.phase !== "uncertain");
  const saved = country.nodes.find((node) => node.favorite);
  const first = country.nodes[0]!;
  // Favorites refer to individual nodes. A country shortcut always names the node it changes.
  const starred = saved ?? active ?? first;
  const measured = country.nodes.map((node) => node.latency).filter((value): value is number => typeof value === "number");
  const minimum = measured.length ? Math.min(...measured) : country.nodes.every((node) => node.latency === null) ? null : undefined;
  const title = escape(country.title);
  const count = messages.count(country.nodes.length);
  const filter = escape([country.title, country.code, ...country.aliases, ...country.nodes.flatMap((node) =>
    [node.label, ...node.variants.flatMap((variant) => [variant.name, variant.protocol])])].join(" ").toLocaleLowerCase(locale));
  const label = escape(messages.inCountry(country.title));
  const flag = `<span class="catalog-flag" aria-hidden="true">${country.flag}</span>`;
  const summary = active?.id === view.manualId ? [count, active.label].join(" · ") : count;
  const row = `<div class="server-card catalog-country" data-server-filter="${filter}" data-server-favorite="${Boolean(saved)}" data-catalog-current="${Boolean(active)}">
    <button class="server-select" data-country-toggle="${key}" aria-controls="country-servers-${key}" aria-label="${label}" aria-expanded="false">
      ${flag}<span class="catalog-copy"><strong>${title}</strong><small>${escape(summary)}</small></span>${ping(minimum, messages)}
    </button>${favorite(starred, view, messages)}
  </div>`;
  const hint = countrySwitchLabel(snapshot, country.nodes.flatMap((node) => node.variants.map((variant) => variant.id)), locale);
  const details = [count, typeof minimum === "number" ? messages.minimumLatency(minimum) : messages.unmeasured, hint].filter(Boolean).join(" · ");
  const best = country.code && country.nodes.length > 1 ? `<button class="catalog-best" data-country-code="${escape(country.code)}"
    aria-label="${escape(messages.selectBest(country.title))}" title="${escape(details)}">
    ${text.best}<small>${escape(details)}</small>
  </button>` : "";
  const panel = `<section class="catalog-country-detail" id="country-servers-${key}" role="region" aria-label="${label}" data-server-filter="${filter}" hidden>
    <div class="catalog-title">${flag}<h2>${title}</h2>${favorite(starred, view, messages)}</div>
    <p class="catalog-sub">${text.choose}</p>
    <div class="server-list catalog-nodes">${country.nodes.map((node) => nodeRow(node, country, view, messages)).join("")}</div>
    ${best}
    ${snapshot.status === "connected" ? `<p class="server-switch-explainer">${glyph("help", 17)}${hotSwitchMessages(locale).hotSwitchHint}</p>` : ""}
  </section>`;
  return { row, panel };
}

function automaticCard(view: ServerView, messages: Messages): string {
  const { automatic, automaticName, automaticLatency, escape, locale } = view;
  const current = automatic && automaticName ? `${messages.current} ${automaticName} · ${automaticLatency}` : "";
  const filter = `${messages.autoSearch} ${messages.automatic} smart auto авто автоматически`.toLocaleLowerCase(locale);
  return `<div class="server-card catalog-auto" data-server-filter="${escape(filter)}">
    <button class="server-select" id="auto-server-button" aria-pressed="${automatic}" aria-label="${messages.selectAuto}" title="${escape(current || messages.autoHint)}">
      <span class="catalog-magic">${glyph("wand", 23)}</span>
      <span class="catalog-copy"><strong>Smart Auto</strong><small>${escape(current || labels[locale].automatic)}</small></span>${checkMark(automatic)}
    </button></div>`;
}

function unlimitedCard(view: ServerView, messages: Messages): string {
  if (!view.unlimitedId) return "";
  const picked = view.manualId === view.unlimitedId;
  const filter = `${messages.unlimitedSearch} ${messages.unlimited} безлимитные серверы автовыбор`.toLocaleLowerCase(view.locale);
  return `<div class="server-card catalog-auto" data-server-filter="${view.escape(filter)}">
    <button class="server-select" data-server-id="${view.escape(view.unlimitedId)}" aria-pressed="${picked}" aria-label="${messages.selectUnlimited}">
      <span class="catalog-magic">${glyph("globe", 23)}</span>
      <span class="catalog-copy"><strong>${messages.unlimited}</strong><small>${messages.unlimitedHint}</small></span>${checkMark(picked)}
    </button></div>`;
}

/** Opening a country is a local preview. Only explicit node and best-server actions switch VPN. */
export class ServerCatalog {
  private query = "";
  private filter: Filter = "all";
  private preview: string | null = null;

  render(view: ServerView): string {
    const { snapshot, countries, locale, escape } = view;
    const copy = desktopMessages(locale);
    const messages = copy.servers;
    const text = labels[locale];
    const groups = countries.map((country, index) => ({ country, index }));
    if (this.filter === "fastest") {
      // Work on the local view model only. Keep the profile and its stable node numbers intact.
      for (const { country } of groups) country.nodes.sort((a, b) => rank(a) - rank(b));
      groups.sort((a, b) => rank(a.country.nodes[0]!) - rank(b.country.nodes[0]!));
    }
    const items = groups.map(({ country, index }) => countryMarkup(country, index, view, messages));
    const hasServers = items.length > 0 || view.unlimitedId !== null;
    return `<section class="server-catalog">
      <header class="catalog-head"><h1>${locale === "ru" ? copy.shell.servers : messages.title}</h1>
        <button id="ping-button" aria-label="${messages.ping}" title="${messages.ping}">${glyph("signal", 19)}</button>
        <button id="refresh-button" aria-label="${messages.refresh}" title="${messages.refresh}">${glyph("refresh", 19)}</button>
      </header>
      <div id="hot-switch-status">${renderHotSwitchNotice(snapshot, locale, escape)}</div>
      <div class="catalog-grid">
        <div class="catalog-tools">
          <label class="catalog-search">${view.searchIcon}
            <input id="server-search-input" type="search" aria-label="${messages.search}" aria-keyshortcuts="/" placeholder="${text.query}" autocomplete="off" value="${escape(this.query)}">
            <kbd aria-hidden="true">/</kbd>
          </label>
          <div class="catalog-filters" role="group" aria-label="${copy.shell.servers}">${filters.map((filter) =>
            `<button id="${filter}-filter-button" data-catalog-filter="${filter}" aria-pressed="${filter === this.filter}">${text[filter]}</button>`
          ).join("")}</div>
        </div>
        <div class="server-list catalog-results" id="catalog-results">
          ${hasServers ? automaticCard(view, messages) + unlimitedCard(view, messages) : ""}
          <div class="catalog-count"><h2>${this.filter === "favorites" ? text.favorites : text.countries}</h2><span></span></div>
          ${items.map((item) => item.row).join("")}
          <div class="server-empty" role="status" hidden>${!hasServers ? messages.empty : this.filter === "favorites" && !this.query.trim() ? text.noFavorites : messages.noResults}</div>
        </div>
        <div class="catalog-inspector" id="catalog-inspector">
          <button class="catalog-back">${glyph("chevron", 17)}${text.back}</button>
          ${items.map((item) => item.panel).join("")}
        </div>
      </div>
    </section>`;
  }

  apply(locale: DesktopLocale): void {
    const catalog = document.querySelector<HTMLElement>(".server-catalog");
    if (!catalog) { this.preview = null; return; }
    const query = this.query.trim().toLocaleLowerCase(locale);
    let matches = 0;
    const visible: HTMLButtonElement[] = [];
    catalog.querySelectorAll<HTMLElement>(".catalog-results > [data-server-filter]").forEach((row) => {
      const match = !query || (row.dataset.serverFilter ?? "").includes(query);
      row.hidden = !match || (this.filter === "favorites" && row.dataset.serverFavorite !== "true")
        || (this.filter === "fastest" && row.classList.contains("catalog-auto"));
      if (!row.hidden) {
        matches++;
        const button = row.querySelector<HTMLButtonElement>("[data-country-toggle]");
        if (button) visible.push(button);
      }
    });
    const compact = window.innerWidth <= 799;
    const preview = visible.find((button) => button.dataset.countryToggle === this.preview);
    const current = visible.find((button) => button.closest('[data-catalog-current="true"]'));
    const active = preview ?? (compact ? null : current ?? visible[0]);
    const inspector = catalog.querySelector<HTMLElement>(".catalog-inspector")!;
    const results = catalog.querySelector<HTMLElement>(".catalog-results")!;
    inspector.hidden = !active;
    results.hidden = compact && Boolean(active);
    catalog.querySelectorAll<HTMLButtonElement>("[data-country-toggle]").forEach((button) => {
      const expanded = active === button;
      button.setAttribute("aria-expanded", String(expanded));
      const panel = document.getElementById(button.getAttribute("aria-controls") ?? "");
      if (panel) panel.hidden = !expanded;
    });
    const count = catalog.querySelector<HTMLElement>(".catalog-count")!;
    count.hidden = !visible.length;
    count.querySelector("span")!.textContent = String(visible.length);
    catalog.querySelector<HTMLElement>(".server-empty")!.hidden = matches > 0;
  }

  bind(locale: DesktopLocale, signal: AbortSignal, render: () => void): void {
    const catalog = document.querySelector<HTMLElement>(".server-catalog");
    if (!catalog) return;
    const results = catalog.querySelector<HTMLElement>(".catalog-results")!;
    const inspector = catalog.querySelector<HTMLElement>(".catalog-inspector")!;
    const back = catalog.querySelector<HTMLButtonElement>(".catalog-back")!;
    const leavePreview = () => {
      const previous = catalog.querySelector<HTMLButtonElement>('[data-country-toggle][aria-expanded="true"]');
      this.preview = null;
      this.apply(locale);
      previous?.focus();
    };
    back.addEventListener("click", leavePreview, { signal });
    inspector.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && window.innerWidth <= 799) { event.preventDefault(); leavePreview(); }
    }, { signal });
    window.addEventListener("resize", () => this.apply(locale), { signal });
    const input = catalog.querySelector<HTMLInputElement>("#server-search-input")!;
    input.addEventListener("input", () => {
      this.query = input.value;
      this.preview = null;
      this.apply(locale);
      results.scrollTop = 0;
    }, { signal });
    catalog.querySelectorAll<HTMLButtonElement>("[data-catalog-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        const filter = filters.find((entry) => entry === button.dataset.catalogFilter);
        if (!filter) return;
        this.filter = filter;
        this.preview = null;
        render();
        results.scrollTop = 0;
      }, { signal });
    });
    catalog.querySelectorAll<HTMLButtonElement>("[data-country-toggle]").forEach((button) => {
      button.addEventListener("click", (event) => {
        this.preview = button.dataset.countryToggle ?? null;
        this.apply(locale);
        inspector.scrollTop = 0;
        if (window.innerWidth <= 799) back.focus();
        else if (!event.detail) inspector.querySelector<HTMLButtonElement>(".catalog-country-detail:not([hidden]) .server-select")?.focus();
      }, { signal });
    });
  }
}
