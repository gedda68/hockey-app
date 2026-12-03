import { describe, expect, it } from "vitest";
import { ageOn, bestTier, orderWeight, paymentLines, priceOrder, stockNeeds, tierApplies, todayBrisbane, validAddress, validContact, validProduct, windowState, type Product } from "@/lib/shop/rules";

const NOW = new Date("2026-12-01T00:00:00Z"); // 10am Brisbane, 2026-12-01
const dinner: Product = {
  productId: "dinner", scopeType: "club", scopeId: "c1", kind: "event", name: "Club dinner", description: "", active: true, gstCode: "GST", categoryId: "inc-fundraising", payMode: "online",
  variants: [{ variantId: "adult", label: "Adult", limit: 2 }, { variantId: "kid", label: "Child", limit: null }, { variantId: "fam", label: "Family", limit: null }],
  tiers: [
    { tierId: "std", label: "Member", cents: 6000, who: "members", variantIds: ["adult"] },
    { tierId: "eb", label: "Early bird member", cents: 5000, who: "members", validTo: "2026-12-05", variantIds: ["adult"] },
    { tierId: "non", label: "Non-member", cents: 8000, who: "non-members", variantIds: ["adult"] },
    { tierId: "kid", label: "Under 13", cents: 2500, who: "anyone", maxAge: 12, variantIds: ["kid"] },
    { tierId: "senior", label: "Senior", cents: 5500, who: "anyone", minAge: 65, variantIds: ["adult"] },
    { tierId: "fam", label: "Family", cents: 15000, who: "anyone", variantIds: ["fam"] },
  ],
  eventDate: "2026-12-20T09:00:00Z", pickup: true, shipping: false, shippingCents: 0, maxPerOrder: 10, closesAt: "2026-12-15T00:00:00Z", images: [], weightGrams: 0,
};
const shirt: Product = { productId: "shirt", scopeType: "club", scopeId: "c1", kind: "merch", name: "Playing shirt", description: "", active: true, gstCode: "GST", categoryId: "inc-merchandise", payMode: "on_pickup", variants: [{ variantId: "m", label: "M", limit: 5 }], tiers: [{ tierId: "p", label: "Price", cents: 4400, who: "anyone" }], pickup: true, shipping: true, shippingCents: 990, maxPerOrder: 4, images: [], weightGrams: 400 };
const products = new Map([[dinner.productId, dinner], [shirt.productId, shirt]]);
const member = { isMember: true, signedIn: true };

describe("prices", () => {
  it("takes the cheapest price that applies, so early bird beats standard until it ends", () => {
    expect(bestTier(dinner, "adult", { isMember: true }, "2026-12-05")?.tierId).toBe("eb");
    expect(bestTier(dinner, "adult", { isMember: true }, "2026-12-06")?.tierId).toBe("std");
  });
  it("charges non-members their own price and members can't use it", () => {
    expect(bestTier(dinner, "adult", { isMember: false }, "2026-12-01")?.tierId).toBe("non");
    expect(tierApplies(dinner.tiers[2], "adult", { isMember: true }, "2026-12-01")).toBe(false);
  });
  it("applies age bands only when the age is known and in range", () => {
    expect(bestTier(dinner, "kid", { isMember: false, age: 9 }, "2026-12-01")?.tierId).toBe("kid");
    expect(bestTier(dinner, "kid", { isMember: false, age: 13 }, "2026-12-01")).toBeNull();
    expect(bestTier(dinner, "kid", { isMember: false }, "2026-12-01")).toBeNull();
    expect(bestTier(dinner, "adult", { isMember: false, age: 70 }, "2026-12-01")?.tierId).toBe("senior");
  });
  it("uses Brisbane's date", () => { expect(todayBrisbane(new Date("2026-12-01T15:00:00Z"))).toBe("2026-12-02"); });
});

describe("order windows", () => {
  it("is open, not yet, or closed", () => {
    expect(windowState(dinner, NOW)).toBe("open");
    expect(windowState({ ...dinner, opensAt: "2026-12-02T00:00:00Z" }, NOW)).toBe("not_yet");
    expect(windowState({ ...dinner, closesAt: "2026-11-30T00:00:00Z" }, NOW)).toBe("closed");
    expect(windowState({ ...dinner, active: false }, NOW)).toBe("closed");
  });
});

describe("pricing an order", () => {
  it("prices lines with GST and pays online for a signed-in member", () => {
    const r = priceOrder([{ productId: "dinner", variantId: "adult", qty: 2 }, { productId: "dinner", variantId: "kid", qty: 1, dob: "2018-03-01" }], products, member, "pickup", NOW);
    expect(r.ok && r.value).toMatchObject({ subtotalCents: 10000 + 2500, totalCents: 12500, gstCents: 909 + 227, payMode: "online" });
  });
  it("lets guests and non-members pay online too, at the non-member price", () => {
    const r = priceOrder([{ productId: "dinner", variantId: "adult", qty: 1 }], products, { isMember: false, signedIn: false }, "pickup", NOW);
    expect(r.ok && [r.value.totalCents, r.value.payMode]).toEqual([8000, "online"]);
  });
  it("pays on pickup when any product asks for it", () => {
    const r = priceOrder([{ productId: "shirt", variantId: "m", qty: 1 }, { productId: "dinner", variantId: "adult", qty: 1 }], products, member, "pickup", NOW);
    expect(r.ok && r.value.payMode).toBe("on_pickup");
  });
  it("adds the highest postage fee once, with its GST", () => {
    const r = priceOrder([{ productId: "shirt", variantId: "m", qty: 2 }], products, member, "ship", NOW);
    expect(r.ok && [r.value.shippingCents, r.value.totalCents, r.value.gstCents]).toEqual([990, 7920 + 990, 720 + 90]); // members: $88.00 less the 10% member discount, plus postage
  });
  it("refuses what can't be done", () => {
    const fail = (i: Parameters<typeof priceOrder>[0], b = member, f: "pickup" | "ship" = "pickup", n = NOW) => { const r = priceOrder(i, products, b, f, n); return r.ok ? "" : r.error; };
    expect(fail([])).toMatch(/empty/);
    expect(fail([{ productId: "nope", variantId: "x", qty: 1 }])).toMatch(/no longer/);
    expect(fail([{ productId: "dinner", variantId: "zzz", qty: 1 }])).toMatch(/Choose an option/);
    expect(fail([{ productId: "dinner", variantId: "adult", qty: 0 }])).toMatch(/how many/);
    expect(fail([{ productId: "dinner", variantId: "kid", qty: 1 }])).toMatch(/date of birth/);
    expect(fail([{ productId: "dinner", variantId: "kid", qty: 1, dob: "2999-01-01" }])).toMatch(/Check the date of birth/);
    expect(fail([{ productId: "dinner", variantId: "kid", qty: 1, dob: "1800-01-01" }])).toMatch(/Check the date of birth/);
    expect(fail([{ productId: "dinner", variantId: "kid", qty: 1, dob: "1996-01-01" }])).toMatch(/isn't available at a price/);
    expect(fail([{ productId: "shirt", variantId: "m", qty: 5 }])).toMatch(/up to 4/);
    expect(fail([{ productId: "dinner", variantId: "adult", qty: 1 }], member, "ship")).toMatch(/only be collected/);
    expect(fail([{ productId: "dinner", variantId: "adult", qty: 1 }], member, "pickup", new Date("2026-12-16T00:00:00Z"))).toMatch(/closed/);
    expect(fail([{ productId: "dinner", variantId: "fam", qty: 1 }], member, "pickup")).toBe("");
  });
});

describe("validProduct", () => {
  const ok = { kind: "merch", name: "Cap", variants: [{ label: "One size", limit: "20" }], tiers: [{ label: "Price", price: 25 }], shipping: true, shippingFee: 8.5 };
  it("accepts a good product, fills ids and converts dollars", () => {
    const r = validProduct(ok);
    expect(r.ok && r.value).toMatchObject({ kind: "merch", gstCode: "GST", categoryId: "inc-merchandise", payMode: "online", pickup: true, shipping: true, shippingCents: 850 });
    expect(r.ok && r.value.variants[0]).toMatchObject({ label: "One size", limit: 20 });
    expect(r.ok && r.value.variants[0].variantId).toMatch(/^v-/);
    expect(r.ok && r.value.tiers[0].cents).toBe(2500);
  });
  it("defaults a ticket for events and forbids postage", () => {
    const r = validProduct({ kind: "event", name: "Dinner", eventDate: "2026-12-20T18:00", tiers: [{ label: "Std", price: 60 }], shipping: true });
    expect(r.ok && [r.value.variants[0].label, r.value.shipping, r.value.categoryId]).toEqual(["Ticket", false, "inc-fundraising"]);
  });
  it("rejects bad input", () => {
    for (const bad of [{ name: " " }, { tiers: [] }, { tiers: [{ label: "x", price: -1 }] }, { tiers: [{ label: "x", price: 5, minAge: 10, maxAge: 5 }] }, { tiers: [{ label: "x", price: 5, validFrom: "2026-02-01", validTo: "2026-01-01" }] }, { variants: [{ label: "A" }, { label: "a" }] }, { variants: [{ label: "A", limit: -3 }] }, { categoryId: "exp-admin" }, { pickup: false, shipping: false }, { opensAt: "2026-02-02T00:00", closesAt: "2026-02-01T00:00" }, { kind: "event" }])
      expect(validProduct({ ...ok, ...bad }).ok).toBe(false);
  });
});

describe("addresses, contacts, payments and stock", () => {
  it("checks an address and contact", () => {
    expect(validAddress({ name: "A", line1: "1 St", suburb: "Bris", state: "qld", postcode: "4000" }).ok).toBe(true);
    expect(validAddress({ name: "A", line1: "1 St", suburb: "Bris", state: "QLD", postcode: "40" }).ok).toBe(false);
    expect(validContact({ name: "A", email: "A@Ex.com" })).toMatchObject({ ok: true, value: { email: "a@ex.com" } });
    expect(validContact({ name: "A", email: "nope" }).ok).toBe(false);
  });
  it("builds payment lines in dollars, with the right owner", () => {
    const r = priceOrder([{ productId: "shirt", variantId: "m", qty: 1 }], products, member, "ship", NOW);
    if (!r.ok) throw new Error(r.error);
    const club = paymentLines(r.value, { type: "club", id: "c1" });
    expect(club).toEqual([expect.objectContaining({ type: "merchandise", clubId: "c1", amount: 39.6, gstIncluded: true, categoryId: "inc-merchandise" }), expect.objectContaining({ name: "Postage", amount: 9.9 })]);
    expect(paymentLines(r.value, { type: "association", id: "a1" }, "c9")[0]).toMatchObject({ type: "association", associationId: "a1", clubId: "c9" });
  });
  it("sums stock needs per variant", () => {
    expect(stockNeeds([{ productId: "p", variantId: "v", qty: 1 }, { productId: "p", variantId: "v", qty: 2 }, { productId: "p", variantId: "w", qty: 1 }])).toEqual([{ productId: "p", variantId: "v", qty: 3 }, { productId: "p", variantId: "w", qty: 1 }]);
  });
});

describe("date of birth, weight and photos", () => {
  it("works out age on the day of the event", () => {
    expect(ageOn("2013-12-21", "2026-12-20")).toBe(12);
    expect(ageOn("2013-12-20", "2026-12-20")).toBe(13);
    const r = priceOrder([{ productId: "dinner", variantId: "kid", qty: 1, dob: "2013-12-21" }], products, member, "pickup", NOW); // 12 on the night
    expect(r.ok && [r.value.lines[0].unitCents, r.value.lines[0].age, r.value.lines[0].ageBased]).toEqual([2500, 12, true]);
    const late = priceOrder([{ productId: "dinner", variantId: "kid", qty: 1, dob: "2013-12-19" }], products, member, "pickup", NOW); // 13 on the night
    expect(late.ok).toBe(false);
  });
  it("adds up an order's weight", () => {
    expect(orderWeight([{ productId: "shirt", qty: 3 }, { productId: "dinner", qty: 2 }, { productId: "nope", qty: 1 }], products)).toBe(1200);
  });
  it("uses a worked-out postage figure in place of the flat fee", () => {
    const r = priceOrder([{ productId: "shirt", variantId: "m", qty: 1 }], products, member, "ship", NOW, { shippingCents: 1500 });
    expect(r.ok && [r.value.shippingCents, r.value.totalCents]).toEqual([1500, 3960 + 1500]); // $44.00 less 10% member discount
  });
  it("keeps only valid photo ids and a sensible weight", () => {
    const r = validProduct({ kind: "merch", name: "Cap", tiers: [{ label: "P", price: 5 }], weightGrams: "250.4", images: [{ imageId: "img-abc123xyz", alt: "Front" }, { imageId: "../../etc", alt: "x" }, { imageId: "img-a", alt: "short" }] });
    expect(r.ok && [r.value.images, r.value.weightGrams]).toEqual([[{ imageId: "img-abc123xyz", alt: "Front" }], 250]);
  });
});
