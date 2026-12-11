import type { ConnectionStatus } from "./contracts";

export type AccessCheck = "loading" | "ready" | "accountError" | "profileError" | "deviceLimit";
type Subscription = { uuid: string; status: string; expireAt: string | null };
export type AccessView = "trial" | "plans" | "renew" | "limited" | "disabled" | Exclude<AccessCheck, "ready">;

function active(item: Subscription, now: number): boolean {
  return item.status.toLowerCase() === "active" && (!item.expireAt || Date.parse(item.expireAt) > now);
}

export function preferredSubscription(items: Subscription[], preferred: string | null, now = Date.now()): string | null {
  const previous = items.find((item) => item.uuid === preferred);
  if (previous && active(previous, now)) return previous.uuid;
  return items.find((item) => active(item, now))?.uuid ?? previous?.uuid ?? items[0]?.uuid ?? null;
}

/** Leave the disconnect button available during transitions and while Kill Switch holds traffic. */
export function accessView(state: {
  accessCheck?: AccessCheck;
  account: { subscriptions: Subscription[]; trialEligible?: boolean } | null;
  selectedSubscriptionId: string | null;
  status: ConnectionStatus;
  settings: { killSwitch: boolean };
  servers: readonly unknown[];
}, now = Date.now()): AccessView | null {
  if (state.status !== "disconnected" && (state.status !== "error" || state.settings.killSwitch)) return null;
  if (state.accessCheck && state.accessCheck !== "ready") return state.accessCheck;
  if (!state.account) return state.servers.length ? null : "loading";
  const items = state.account.subscriptions;
  if (!items.length) return state.account.trialEligible === true ? "trial" : "plans";
  const selected = items.find((item) => item.uuid === state.selectedSubscriptionId);
  if (!selected) return "profileError";
  if (active(selected, now)) return state.servers.length ? null : "profileError";
  if (selected.status.toLowerCase() === "expired" || (selected.expireAt && Date.parse(selected.expireAt) <= now)) return "renew";
  return selected.status.toLowerCase() === "limited" ? "limited" : "disabled";
}
