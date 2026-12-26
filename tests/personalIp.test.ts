import { describe, expect, it, vi } from "vitest";
import { personalFields, personalOrder, personalCheckout, personalMethods, type PersonalOrder } from "../src/desktop-core/shared/personalIp";
import { PersonalIpPanel } from "../src/desktop-core/renderer/personalIp";

const uuid = "11111111-1111-4111-8111-111111111111";
const offer = { countries: ["NL", "GB"], priceRub: 349, state: "available" };
const active = { ...offer, country: "NL", state: "active", address: "192.0.2.3",
  until: "2027-01-15T12:00:00Z", usage: { usedBytes: 100e9, limitBytes: 100e9, connections: 5,
    connectionLimit: 100, resetAt: 1800000000, sampled: 1790000000 } };
const order: PersonalOrder = { subscriptionId: uuid, country: "NL", paymentMethodId: "sbp", kind: "personal_ip" };
const item = (ip: unknown) => ({ uuid, ...personalFields(ip) });
describe("Dedicated IP", () => {
  it("omits unoffered or invalid cards and strips unrecognized fields", () => {
    const panel = new PersonalIpPanel();
    for (const data of [undefined, {}, { ...offer, countries: ["UA"] }, { ...active, address: "<b>" },
      { ...active, country: "../../" }, { ...offer, state: "invalid" }]) expect(panel.render(item(data), "ru")).toBe("");
    expect(personalFields({ ...active, extra: "hidden" })).toEqual({ personalIp: { ...active, refundPending: false } });
  });
  it("authorizes a single subscription, state and country and never forwards arbitrary fields", () => {
    expect(personalOrder(order, [])).toBeNull();
    for (const change of [{ country: "US" }, { paymentMethodId: "unknown" }, { kind: "personal_renew" }, { subscriptionId: "other" }]) {
      expect(personalOrder({ ...order, ...change }, [item(offer)])).toBeNull();
    }
    expect(personalOrder({ ...order, price: 1 }, [item(offer)])).toEqual(order);
    expect(personalOrder(order, [item(active)])).toBeNull();
    const renew = { ...order, kind: "personal_renew" };
    expect(personalOrder(renew, [item(active)])).toEqual(renew);
    expect(personalOrder({ ...renew, country: "GB" }, [item(active)])).toBeNull();
    expect(personalOrder(renew, [item({ ...active, refundPending: true })])).toBeNull();
  });
  it("matches the displayed total and provider for owner-configured payment methods", async () => {
    const methods = personalMethods({ paymentMethods: [
      { id: "card", title: "Картой", feePercent: 0, fixedTotal: true },
      { id: "sbp_backup", title: "Запасной СБП", feePercent: 4, fixedTotal: true },
      { id: "sbp", title: "<u>", feePercent: 0, fixedTotal: true },
    ] });
    expect(methods.map(m => m.id)).toEqual(["card", "sbp_backup"]);
    const panel = new PersonalIpPanel();
    const api = { personalPaymentMethods: async () => methods, refreshAccount: vi.fn(), payPersonalIp: vi.fn(async () => {}), openCabinet: vi.fn() };
    for (const ipAction of ["open", "country", "sbp_backup"]) {
      await panel.act({ ipAction, region: "NL" }, item(offer), api, () => {}, () => {});
    }
    expect(panel.render(item(offer), "ru")).toContain("Запасной СБП · 363 ₽");
    await panel.act({ ipAction: "pay" }, item(offer), api, () => {}, () => {});
    const request = { ...order, paymentMethodId: "sbp_backup" as const, expectedAmountRub: 363 };
    expect(api.payPersonalIp).toHaveBeenCalledWith(request);
    expect(personalOrder(request, [item(offer)])).toEqual(request);
    const url = "https://payment.platega.com/p/test";
    const checkout = (amountRub: number) => personalCheckout({ ok: true, order: { ...request, amountRub, paymentUrl: url } }, request);
    expect(checkout(363)).toBe(url);
    expect(checkout(364)).toBeNull();
  });
  it("opens only matching orders and payment origins", () => {
    const checkout = (paymentUrl: string, kind = order.kind) => personalCheckout({ ok: true, order: {
      ...order, amountRub: 349, kind, paymentUrl,
    } }, order);
    const valid = "https://pay.platega.io/p/test";
    expect(checkout(valid)).toBe(valid);
    const invoice = `https://pay.anore.cc/${uuid}`;
    expect(checkout(invoice)).toBe(invoice);
    for (const url of [`${invoice}?next=other`, `${invoice}#fragment`, `https://pay.anore.cc.example.org/${uuid}`,
      `https://user@pay.anore.cc/${uuid}`, "https://pay.anore.cc/other"]) expect(checkout(url)).toBeNull();
    expect(checkout(valid, "personal_renew")).toBeNull();
    for (const url of ["https://pay.platega.io.evil.test/", "http://app.platega.io/",
      "https://pay.platega.io:444/", "https://user@pay.platega.io/", "file:///test", ""]) expect(checkout(url)).toBeNull();
  });
  it("keeps the existing address visible and disables repeat orders while waiting, paused or refunding", () => {
    const panel = new PersonalIpPanel();
    for (const overrides of [{ state: "waiting" }, { state: "suspended" }, { refundPending: true }]) {
      const html = panel.render(item({ ...active, ...overrides }), "ru");
      expect(html).toContain(active.address);
      expect(html).toContain("5 / 100");
      expect(html).toContain("Лимит IP исчерпан");
      expect(html).not.toContain('data-ip-action="open"');
    }
    expect(panel.render(item(active), "en")).toContain("Website routes");
  });
  it("requires the country and a separate checkout action and blocks a second click", async () => {
    const panel = new PersonalIpPanel();
    const methods = personalMethods({ paymentMethods: [
      { id: "sbp", feePercent: 0 }, { id: "crypto", feePercent: 1 }, { id: "invalid", feePercent: 0 },
    ] });
    expect(methods.map(m => m.id)).toEqual(["sbp", "crypto"]);
    const api = { personalPaymentMethods: async () => methods, refreshAccount: vi.fn(), payPersonalIp: vi.fn(async () => {}), openCabinet: vi.fn() };
    const act = (ipAction: string, region = "") => {
      return panel.act({ ipAction, region }, item(offer), api, () => {}, () => {});
    };
    await act("open");
    expect(panel.render(item(offer), "ru")).toContain("Великобритания");
    expect(panel.render(item(offer), "ru")).not.toContain('data-ip-action="pay"');
    await act("country", "GB");
    await act("crypto");
    expect(api.payPersonalIp).not.toHaveBeenCalled();
    await Promise.all([act("pay"), act("pay")]);
    expect(api.payPersonalIp).toHaveBeenCalledExactlyOnceWith({ ...order, country: "GB", paymentMethodId: "crypto" });
  });
});
