export interface PersonalUsage {
  usedBytes: number;
  limitBytes: number;
  connections: number;
  connectionLimit: number;
  resetAt: number;
  sampled: number;
}

export interface PersonalIp {
  priceRub: number;
  countries: string[];
  state: "available" | "active" | "waiting" | "suspended";
  refundPending: boolean;
  country?: string;
  address?: string;
  until?: string;
  usage?: PersonalUsage;
}

export interface PersonalOrder {
  kind: "personal_ip" | "personal_renew";
  subscriptionId: string;
  country: string;
  paymentMethodId: "sbp" | "card" | "sbp_backup" | "crypto";
  expectedAmountRub?: number;
}

export function isPaymentMethod(value: unknown): value is PersonalOrder["paymentMethodId"] {
  return value === "sbp" || value === "card" || value === "sbp_backup" || value === "crypto";
}

const regions = new Set("US GB DE NL FR CA CZ JP HK SG KR IT ES PL IL TW IN BR TH TR RO LV AT".split(" "));
const region = (value: unknown): value is string => typeof value === "string" && regions.has(value);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const count = (value: unknown, min = 0): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min;

function usageOf(data: unknown): PersonalUsage | undefined {
  if (!record(data)) return;
  const { usedBytes, limitBytes, connections, connectionLimit, resetAt, sampled } = data;
  if (count(usedBytes) && count(limitBytes, 1) && count(connections) && count(connectionLimit, 1)
    && count(resetAt, 1) && count(sampled, 1) && resetAt < 1e11 && sampled < 1e11) {
    return { usedBytes, limitBytes, connections, connectionLimit, resetAt, sampled };
  }
}

// Only customer-visible fields cross the preload boundary. Older servers omit this offer.
export function personalFields(data: unknown): { personalIp?: PersonalIp } {
  if (!record(data)) return {};
  const { priceRub, state, address, until, country, refundPending } = data;
  if (!count(priceRub, 1) || !Array.isArray(data.countries) || data.countries.length > 100
    || (state !== "available" && state !== "active" && state !== "waiting" && state !== "suspended")
    || (refundPending !== undefined && typeof refundPending !== "boolean")) return {};
  const countries = [...new Set(data.countries.filter(region))];
  if (!countries.length || (state !== "available" && !region(country))) return {};
  if (address !== undefined && (typeof address !== "string" || address.split(".").length !== 4
    || !address.split(".").every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255))) return {};
  if (state === "active" && !address) return {};
  const usage = usageOf(data.usage);
  return { personalIp: {
    priceRub, countries, state, refundPending: refundPending === true,
    ...(region(country) && { country }), ...(address && { address }),
    ...(typeof until === "string" && Number.isFinite(Date.parse(until)) && { until }),
    ...(usage && { usage }),
  } };
}

export function personalOrder(input: unknown, subscriptions: readonly { uuid: string; personalIp?: PersonalIp }[]): PersonalOrder | null {
  if (!record(input)) return null;
  const { kind, subscriptionId, country, paymentMethodId, expectedAmountRub } = input;
  if (typeof subscriptionId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(subscriptionId)
    || !region(country) || !isPaymentMethod(paymentMethodId)
    || (expectedAmountRub !== undefined && (!count(expectedAmountRub, 1) || expectedAmountRub > 1_000_000))) return null;
  const ip = subscriptions.find(item => item.uuid === subscriptionId)?.personalIp;
  if (!ip || ip.refundPending) return null;
  if ((kind === "personal_ip" && ip.state === "available" && ip.countries.includes(country))
    || (kind === "personal_renew" && ip.state === "active" && ip.address && ip.country === country)) {
    return { kind, subscriptionId, country, paymentMethodId, ...(expectedAmountRub !== undefined && { expectedAmountRub }) };
  }
  return null;
}

export interface PersonalMethod {
  id: PersonalOrder["paymentMethodId"];
  feePercent: number;
  title?: string;
  fixedTotal?: boolean;
}

export function ipTotal(base: number, method?: PersonalMethod): number {
  return method?.fixedTotal ? Math.ceil(base * (100 + method.feePercent) / 100) : base;
}

export function personalMethods(catalog: unknown): PersonalMethod[] {
  const methods: PersonalMethod[] = [];
  if (record(catalog) && Array.isArray(catalog.paymentMethods)) {
    for (const method of catalog.paymentMethods) {
      if (!record(method)) continue;
      const { id, feePercent, fixedTotal, title } = method;
      if (fixedTotal === true && (typeof title !== "string" || !title.trim() || title.length > 72
        || /[<>&%₽]|anore|platega/i.test(title) || !Number.isInteger(feePercent))) continue;
      if (isPaymentMethod(id) && typeof feePercent === "number" && feePercent >= 0 && feePercent <= 100
        && !methods.some(m => m.id === id)) methods.push({
          id, feePercent, ...(fixedTotal === true && typeof title === "string" && { title, fixedTotal }),
        });
    }
  }
  return methods;
}

const origins = new Set(["https://payment.platega.com", "https://app.platega.io", "https://pay.platega.io"]);

export function personalCheckout(response: unknown, request: PersonalOrder): string | null {
  if (!record(response) || response.ok !== true || !record(response.order)) return null;
  const { paymentUrl, kind, amountRub, paymentMethodId } = response.order;
  if (kind !== request.kind || paymentMethodId !== request.paymentMethodId || !count(amountRub, 1)
    || (request.expectedAmountRub !== undefined && amountRub !== request.expectedAmountRub)
    || typeof paymentUrl !== "string" || !paymentUrl.startsWith("https://") || !URL.canParse(paymentUrl)) return null;
  const url = new URL(paymentUrl);
  if (request.expectedAmountRub !== undefined && (request.paymentMethodId === "sbp_backup") !== origins.has(url.origin)) return null;
  if (url.origin === "https://pay.anore.cc") {
    return /^https:\/\/pay\.anore\.cc\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(paymentUrl) ? url.href : null;
  }
  return origins.has(url.origin) && !url.username && !url.password && !url.hash ? url.href : null;
}
