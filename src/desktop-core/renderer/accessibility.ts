const CONTROL = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex="0"]';
const DIALOG = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
const KEYS = ["id", "data-tab", "data-server-id", "data-country-code", "data-country-toggle", "data-favorite-server-id", "data-setting", "data-process-name", "data-subscription-id", "data-devices-subscription-id", "data-revoke-device-id", "data-shield-subscription-id", "data-renew-subscription-id", "data-remote-device-id", "data-remote-command", "data-remote-note", "data-drop-send", "data-game-id", "data-game-session", "data-approval-number"];
const SHORTCUT_TABS = ["home", "servers", "stats", "profile"];

export function tabKeyShortcut(tab: string): string | null {
  const index = SHORTCUT_TABS.indexOf(tab);
  return index < 0 ? null : `Control+${index + 1} Meta+${index + 1}`;
}

function key(node: Node): string | null {
  if (!(node instanceof Element)) return null;
  for (const attribute of KEYS) {
    const value = node.getAttribute(attribute);
    if (value) return `${node.tagName}:${attribute}:${value}`;
  }
  if (node.matches(DIALOG)) return node.getAttribute("aria-labelledby");
  // Key the container as well as its control when lists reorder.
  if (node.matches(".server-card,.subscription-wrap,.device-row,.dialog-backdrop")) {
    const control = node.querySelector(node.matches(".dialog-backdrop") ? DIALOG : CONTROL);
    const controlKey = control && key(control);
    if (controlKey) return `container:${controlKey}`;
  }
  return null;
}
function compatible(left: Node, right: Node): boolean {
  return left.nodeType === right.nodeType && left.nodeName === right.nodeName && key(left) === key(right);
}
function reconcile(parent: Node, template: Node): void {
  let cursor = parent.firstChild;
  for (const desired of Array.from(template.childNodes)) {
    let current: Node | undefined = cursor && compatible(cursor, desired) ? cursor : undefined;
    const desiredKey = key(desired);
    if (!current && desiredKey) current = Array.from(parent.childNodes).find((child) => compatible(child, desired));
    if (!current) {
      current = desired.cloneNode(true);
      parent.insertBefore(current, cursor);
    } else if (current !== cursor) {
      // Chromium's state-preserving move keeps focus and open native controls.
      if (parent instanceof Element && "moveBefore" in parent && typeof parent.moveBefore === "function") {
        parent.moveBefore(current, cursor);
      } else parent.insertBefore(current, cursor);
    }
    if (current instanceof Element && desired instanceof Element) {
      for (const attr of Array.from(current.attributes)) if (!desired.hasAttribute(attr.name)) current.removeAttribute(attr.name);
      for (const attr of Array.from(desired.attributes)) if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
      reconcile(current, desired);
      // Keep unfinished edits/caret in the focused control across snapshots.
      if (current !== document.activeElement) {
        if (current instanceof HTMLInputElement && desired instanceof HTMLInputElement) current.value = desired.value;
        if (current instanceof HTMLSelectElement && desired instanceof HTMLSelectElement) current.value = desired.value;
      }
    } else if (current.nodeValue !== desired.nodeValue) current.nodeValue = desired.nodeValue;
    cursor = current.nextSibling;
  }
  while (cursor) { const next = cursor.nextSibling; parent.removeChild(cursor); cursor = next; }
}
export function patchHtml(root: HTMLElement, html: string): void {
  const active = document.activeElement;
  const activeKey = active ? key(active) : null;
  const input = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active : null;
  const value = input?.value;
  const start = input?.selectionStart;
  const end = input?.selectionEnd;
  const direction = input?.selectionDirection;
  const template = document.createElement("template");
  template.innerHTML = html;
  // Pending actions remain focusable: native disabled buttons drop focus when
  // a progress snapshot arrives. KeyboardNavigation blocks their activation.
  template.content.querySelectorAll("button[disabled]").forEach((button) => {
    button.removeAttribute("disabled");
    button.setAttribute("aria-disabled", "true");
  });
  reconcile(root, template.content);
  if (active instanceof HTMLElement && root.contains(active) && document.activeElement !== active) active.focus({ preventScroll: true });
  if (input && document.activeElement === input && value !== undefined && input.value !== value) input.value = value;
  if (input && document.activeElement === input && typeof start === "number" && typeof end === "number"
    && (input.selectionStart !== start || input.selectionEnd !== end)) input.setSelectionRange(start, end, direction ?? undefined);
  if (activeKey && active instanceof HTMLElement && !active.isConnected) {
    Array.from(root.querySelectorAll<HTMLElement>(CONTROL)).find((element) => key(element) === activeKey)?.focus({ preventScroll: true });
  }
}
export function focusable(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CONTROL)).filter((node) => node.tabIndex >= 0
    && !node.closest('[hidden], [inert]') && (typeof node.checkVisibility === "function"
      ? node.checkVisibility({ visibilityProperty: true })
      : getComputedStyle(node).display !== "none" && getComputedStyle(node).visibility === "visible"));
}
export class KeyboardNavigation {
  private modal: HTMLElement | null = null;
  private readonly lastModalFocus = new WeakMap<HTMLElement, HTMLElement>();
  private trigger: HTMLElement | null = null;
  private triggerKey: string | null = null;
  constructor(private readonly root: HTMLElement, private readonly dismiss: (modal: HTMLElement) => void, private readonly powerShortcut = false) {
    document.addEventListener("keydown", (event) => this.onKey(event));
    document.addEventListener("focusin", (event) => {
      if (this.root.isConnected && this.modal && event.target instanceof Node && !this.modal.contains(event.target)) this.focusModal();
    });
    this.root.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest('button[aria-disabled="true"]')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, { capture: true });
  }
  beforeRender(): void {
    if (!(document.activeElement instanceof HTMLElement)) return;
    if (this.modal?.contains(document.activeElement)) {
      this.lastModalFocus.set(this.modal, document.activeElement);
    } else if (!this.modal) {
      this.trigger = document.activeElement;
      this.triggerKey = key(this.trigger);
    }
  }
  afterRender(): void {
    const previous = this.modal;
    // The last modal is on top: a sign-in approval can open over another dialog.
    this.modal = Array.from(this.root.querySelectorAll<HTMLElement>(DIALOG)).at(-1) ?? null;
    for (const section of Array.from(this.root.children)) {
      if (section instanceof HTMLElement) section.inert = this.modal !== null && !section.contains(this.modal);
    }
    if (this.modal && !previous) this.focusModal();
    else if (this.modal && !this.modal.contains(document.activeElement)) this.focusModal();
    else if (!this.modal && previous) {
      const target = this.trigger?.isConnected ? this.trigger : focusable(this.root).find((node) => key(node) === this.triggerKey);
      (target ?? focusable(this.root)[0])?.focus({ preventScroll: true });
      this.trigger = null;
    }
  }
  private focusModal(): void {
    if (!this.modal) return;
    this.modal.tabIndex = -1;
    const items = focusable(this.modal);
    const previous = this.lastModalFocus.get(this.modal);
    const first = items.find((item) => item === previous) ?? items.find((item) => item.hasAttribute("data-approval-number")) ?? items[0];
    (first ?? this.modal).focus({ preventScroll: true });
  }
  private onKey(event: KeyboardEvent): void {
    if (!this.root.isConnected) return;
    if (event.isComposing || event.defaultPrevented || event.altKey) return;
    if (this.modal) {
      if (event.key === "Escape") { event.preventDefault(); this.dismiss(this.modal); return; }
      if (event.key === "Tab") {
        const items = focusable(this.modal);
        const first = items[0]; const last = items.at(-1);
        if (!first) { event.preventDefault(); this.focusModal(); }
        else if (event.shiftKey && (document.activeElement === first || document.activeElement === this.modal)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        return;
      }
    }
    const target = event.target;
    const editing = target instanceof Element && target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])');
    if (editing) return;
    if (!this.modal && (event.ctrlKey || event.metaKey) && /^[1-4]$/.test(event.key)) {
      const tab = SHORTCUT_TABS[Number(event.key) - 1];
      const button = this.root.querySelector<HTMLButtonElement>(`.nav [data-tab="${tab}"]`);
      if (button) { event.preventDefault(); button.focus(); button.click(); }
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    if (event.key === "/") {
      if (this.modal) {
        const search = this.modal.querySelector<HTMLInputElement>('input[type="search"]');
        if (search) { event.preventDefault(); search.focus(); }
      } else {
        const servers = this.root.querySelector<HTMLButtonElement>('.nav [data-tab="servers"]');
        if (servers) {
          event.preventDefault();
          servers.click();
          this.root.querySelector<HTMLElement>("#server-search-input")?.focus();
        }
      }
      return;
    }
    if (target instanceof HTMLElement && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      const list = target.closest(".server-list,.process-list,.device-list,.nav");
      if (list) {
        const selector = list.matches(".server-list") ? (target.matches(".favorite-button") ? ".favorite-button" : ".server-select") : CONTROL;
        const items = focusable(list).filter((item) => item.matches(selector));
        const index = items.indexOf(target);
        if (index >= 0) {
          const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
          event.preventDefault(); items[next]?.focus();
        }
      }
    }
    // Native buttons already support Enter/Space. The global power shortcut
    // applies only when focus is not on another interactive control.
    if (this.powerShortcut && !this.modal && !event.repeat && (event.key === " " || event.key === "Enter") && !(target instanceof Element && target.closest(CONTROL))) {
      const power = document.getElementById("power-button");
      if (power) { event.preventDefault(); power.click(); }
    }
  }
}
