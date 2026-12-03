import { describe, expect, it } from "vitest";
import { MEMBER_DISCOUNT_PERCENT, lineAmounts, paymentLines, priceOrder, salePrice, validProduct, validSalePercent, type Product } from "@/lib/shop/rules";

const NOW = new Date("2026-12-01T00:00:00Z");
const shorts: Product = {
  productId: "shorts", scopeType: "club", scopeId: "c1", kind: "merch", name: "Mens shorts", description: "", active: true, gstCode: "GST", categoryId: "inc-uniform", payMode: "online",
  variants: [{ variantId: "m", label: "M", limit: null }], tiers: [{ tierId: "t", label: "Price", cents: 4500, who: "anyone" }],
  pickup: true, shipping: false, shippingCents: 0, maxPerOrder: 10, images: [], weightGrams: 0,
};
const sock: Product = { ...shorts, productId: "sock", name: "Socks", tiers: [{ tierId: "t", label: "Price", cents: 2000, who: "anyone" }] };
const ticket: Product = { ...shorts, productId: "dinner", kind: "event", name: "Dinner", eventDate: "2026-12-20T09:00:00.000Z", tiers: [{ tierId: "t", label: "Adult", cents: 6000, who: "anyone" }] };
const input = (productId: string, qty = 1) => ({ productId, variantId: productId === "dinner" ? "m" : "m", qty });
const order = (ps: Product[], lines: ReturnType<typeof input>[], isMember: boolean) => {
  const r = priceOrder(lines, new Map(ps.map((p) => [p.productId, p])), { isMember, signedIn: isMember }, "pickup", NOW);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe("sale percent", () => {
  it("takes the percent off: $45.00 at 10% is $40.50", () => {
    expect(salePrice(4500, 10)).toBe(4050);
    expect(salePrice(4500, 100)).toBe(0);
    expect(salePrice(999, 15)).toBe(849); // 849.15 rounded to the cent
  });
  it("accepts whole numbers 1 to 100 only", () => {
    for (const ok of [1, 10, 100, "10", " 55 "]) expect(validSalePercent(ok)).not.toBeNull();
    for (const bad of [0, 101, -5, 10.5, "10.5", "abc", "", null, undefined, "1e2"]) expect(validSalePercent(bad)).toBeNull();
  });
  it("is checked when a product is saved", () => {
    const base = { kind: "merch", name: "Shorts", variants: [{ label: "M", limit: "" }], tiers: [{ label: "Price", price: 45 }] };
    expect(validProduct({ ...base, onSale: true, salePercent: "10" })).toMatchObject({ ok: true, value: { onSale: true, salePercent: 10 } });
    expect(validProduct({ ...base, onSale: true, salePercent: "150" }).ok).toBe(false);
    expect(validProduct({ ...base, onSale: true, salePercent: "7.5" }).ok).toBe(false);
    expect(validProduct({ ...base, onSale: true, salePercent: "" }).ok).toBe(false);
    const off = validProduct({ ...base, onSale: false, salePercent: "10" });
    expect(off.ok && off.value.onSale).toBeUndefined();
    const ev = validProduct({ ...base, kind: "event", eventDate: "2026-12-20T09:00:00.000Z", onSale: true, salePercent: "10" });
    expect(ev.ok && ev.value.onSale).toBeUndefined();
  });
});

describe("line amounts", () => {
  it("applies the sale to each product independently", () => {
    const a = lineAmounts({ ...shorts, onSale: true, salePercent: 10 }, 4500, 2, false);
    expect(a).toMatchObject({ listUnitCents: 4500, unitCents: 4050, grossCents: 8100, memberDiscountCents: 0, salePercent: 10 });
    expect(lineAmounts(sock, 2000, 1, false)).toMatchObject({ unitCents: 2000, grossCents: 2000, salePercent: 0 });
  });
  it("takes the member discount off the sale total, for merchandise only", () => {
    const a = lineAmounts({ ...shorts, onSale: true, salePercent: 10 }, 4500, 1, true);
    expect(a.memberDiscountCents).toBe(405); // 10% of $40.50
    expect(a.grossCents).toBe(3645);
    expect(lineAmounts(ticket, 6000, 1, true).memberDiscountCents).toBe(0);
  });
});

describe("pricing an order", () => {
  it("non-members pay the sale price with no member discount", () => {
    const o = order([{ ...shorts, onSale: true, salePercent: 10 }, sock], [input("shorts"), input("sock")], false);
    expect(o.totalCents).toBe(4050 + 2000);
    expect(o.memberDiscountCents).toBe(0);
  });
  it("members get 10% off, itemised, on top of the sale", () => {
    const o = order([{ ...shorts, onSale: true, salePercent: 10 }, sock], [input("shorts"), input("sock")], true);
    expect(MEMBER_DISCOUNT_PERCENT).toBe(10);
    expect(o.memberDiscountCents).toBe(405 + 200);
    expect(o.lines.map((l) => l.unitCents * l.qty).reduce((a, b) => a + b, 0) - o.memberDiscountCents!).toBe(o.totalCents);
    expect(o.totalCents).toBe(3645 + 1800);
    expect(o.lines[0]).toMatchObject({ listUnitCents: 4500, salePercent: 10, memberDiscountCents: 405 });
  });
  it("leaves event tickets at their own price for members", () => {
    expect(order([ticket], [input("dinner")], true).totalCents).toBe(6000);
  });
  it("GST and the payment record use the amounts actually payable", () => {
    const o = order([{ ...shorts, onSale: true, salePercent: 10 }], [input("shorts")], true);
    expect(o.gstCents).toBe(Math.round(3645 / 11));
    const lines = paymentLines(o, { type: "club", id: "c1" });
    expect(lines[0].amount).toBe(36.45);
    expect(lines[0].name).toContain("10% off sale");
    expect(lines[0].name).toContain("member discount");
  });
});

describe("early bird tickets", () => {
  const ev = { kind: "event", onSale: false, earlyBirds: [{ kind: "early", percent: 10, until: "2026-12-10" }, { kind: "super", percent: 20, until: "2026-12-05" }] } as unknown as Product;
  it("the biggest offer still running applies, then none after the last day", () => {
    expect(lineAmounts(ev, 5000, 2, false, "2026-12-05")).toMatchObject({ unitCents: 4000, grossCents: 8000, earlyBird: { kind: "super" } });
    expect(lineAmounts(ev, 5000, 2, false, "2026-12-06")).toMatchObject({ unitCents: 4500, earlyBird: { kind: "early" } });
    expect(lineAmounts(ev, 5000, 2, false, "2026-12-11")).toMatchObject({ unitCents: 5000, earlyBird: null });
  });
  it("members get no extra 10% on tickets", () => {
    expect(lineAmounts(ev, 5000, 1, true, "2026-12-01").memberDiscountCents).toBe(0);
  });
  it("validates whole-number percent and a last day, and keeps blank offers out", () => {
    const base = { kind: "event", name: "Dinner", eventDate: "2026-12-20T09:00:00.000Z", variants: [{ label: "Ticket", limit: "" }], tiers: [{ label: "Price", price: 50 }] };
    expect(validProduct({ ...base, earlyBirds: [{ kind: "super", percent: "20", until: "2026-12-05" }, { kind: "early", percent: "", until: "" }] })).toMatchObject({ ok: true, value: { earlyBirds: [{ kind: "super", percent: 20, until: "2026-12-05" }] } });
    expect(validProduct({ ...base, earlyBirds: [{ kind: "early", percent: "10.5", until: "2026-12-05" }] }).ok).toBe(false);
    expect(validProduct({ ...base, earlyBirds: [{ kind: "early", percent: "10", until: "" }] }).ok).toBe(false);
  });
});
