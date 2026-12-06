// lib/shop/rules.ts — the pure rules for a club's or association's shop: products (merchandise and events), sizes and
// ticket types with stock, price tiers (member / non-member / age / early bird), order windows, pickup or postage,
// and pricing an order. No database in here.
import { categoryById, gstOf, type GstCode } from "@/lib/finance/books";

export type Kind = "merch" | "event";
export type Who = "anyone" | "members" | "non-members";
export type PayMode = "online" | "on_pickup"; // online = added to the member's fees; on_pickup = pay when collected, or at the door

export type Gender = "male" | "female" | "unisex";
export const GENDERS: { value: Gender; label: string }[] = [{ value: "male", label: "Male" }, { value: "female", label: "Female" }, { value: "unisex", label: "Unisex" }];

export interface Variant { variantId: string; label: string; limit: number | null } // limit null = unlimited
export interface Tier { tierId: string; label: string; cents: number; who: Who; minAge?: number; maxAge?: number; validFrom?: string; validTo?: string; variantIds?: string[] }
/** An early-bird offer on event tickets: a whole-number % off every price until the end of the named day. */
export interface EarlyBird { kind: "super" | "early"; percent: number; until: string }
export const EARLY_BIRD_LABELS: Record<EarlyBird["kind"], string> = { super: "Super early bird", early: "Early bird" };
export interface Product {
  productId: string; scopeType: "club" | "association"; scopeId: string; kind: Kind; name: string; description: string; active: boolean;
  gstCode: GstCode; categoryId: string; payMode: PayMode;
  onSale?: boolean; salePercent?: number; // sale: whole-number % (1-100) taken off every price of this item
  earlyBirds?: EarlyBird[]; // event tickets: whole-number % off until a date (Brisbane), best one that is still running applies
  gender?: Gender; // playing kit and merchandise only; older items have none
  variants: Variant[]; tiers: Tier[];
  opensAt?: string; closesAt?: string; // ISO date-times when orders are accepted
  eventDate?: string; eventPlace?: string;
  pickup: boolean; shipping: boolean; shippingCents: number; pickupNote?: string;
  maxPerOrder: number;
  images: ProductImage[]; weightGrams: number; // weight of one item, for working out postage
  /** Club-site shop buttons this item is shown under ("main" = the Shop button itself, otherwise the button's id). Missing = every page. */
  pageIds?: string[];
}

/** Is this item shown under the given shop button ("main" or a button id)? Items with no choice made show everywhere.
 *  An item on sale, or with an early-bird price still running, is always on the main Shop button as well, until the sale or early bird ends. */
export const onShopPage = (p: Pick<Product, "kind" | "onSale" | "salePercent" | "earlyBirds"> & { pageIds?: string[] }, pageId: string, today = todayBrisbane(new Date())): boolean =>
  !Array.isArray(p.pageIds) || p.pageIds.includes(pageId) || (pageId === "main" && isPromoted(p, today));

/** On sale, or an early-bird discount that has not expired. */
export const isPromoted = (p: Pick<Product, "kind" | "onSale" | "salePercent" | "earlyBirds">, today = todayBrisbane(new Date())): boolean =>
  (!!p.onSale && !!p.salePercent) || !!activeEarlyBird(p, today);

/** Tidy a list of page ids from the admin form; null when nothing is chosen (= every page). */
export function cleanPageIds(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const ids = [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 12);
  return ids;
}
export interface ProductImage { imageId: string; alt: string }

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const MAX_CENTS = 100_000_000;
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const isStamp = (s: unknown): s is string => typeof s === "string" && !Number.isNaN(Date.parse(s));
const newId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
const age = (v: unknown): number | undefined => { const n = Number(v); return v === "" || v == null || !Number.isFinite(n) ? undefined : Math.round(n); };

/** Checks and tidies what the admin form sends. Ids are filled in for new sizes and prices. */
export function validProduct(b: Record<string, unknown>): Checked<Omit<Product, "productId" | "scopeType" | "scopeId">> {
  const kind: Kind = b.kind === "event" ? "event" : "merch";
  const name = String(b.name ?? "").trim();
  if (!name || name.length > 120) return { ok: false, error: "Give the product a name of up to 120 characters." };
  const description = String(b.description ?? "").trim().slice(0, 2000);
  const gstCode: GstCode = b.gstCode === "FRE" ? "FRE" : "GST";
  const cat = categoryById(String(b.categoryId ?? (kind === "event" ? "inc-fundraising" : "inc-merchandise")));
  if (!cat || cat.direction !== "income") return { ok: false, error: "Choose an income category." };

  const rawVariants = Array.isArray(b.variants) ? (b.variants as Record<string, unknown>[]) : [];
  const variants: Variant[] = [];
  for (const v of rawVariants) {
    const label = String(v?.label ?? "").trim().slice(0, 60);
    if (!label) continue;
    const lim = v.limit === "" || v.limit == null ? null : Math.round(Number(v.limit));
    if (lim !== null && (!Number.isFinite(lim) || lim < 0 || lim > 100000)) return { ok: false, error: `Stock for "${label}" must be a whole number, or empty for no limit.` };
    variants.push({ variantId: typeof v.variantId === "string" && v.variantId ? v.variantId : newId("v"), label, limit: lim });
  }
  if (!variants.length) variants.push({ variantId: newId("v"), label: kind === "event" ? "Ticket" : "Standard", limit: null });
  if (new Set(variants.map((v) => v.label.toLowerCase())).size !== variants.length) return { ok: false, error: "Two options have the same name." };
  const vIds = new Set(variants.map((v) => v.variantId));

  const rawTiers = Array.isArray(b.tiers) ? (b.tiers as Record<string, unknown>[]) : [];
  const tiers: Tier[] = [];
  for (const t of rawTiers) {
    const label = String(t?.label ?? "").trim().slice(0, 60);
    if (!label) continue;
    const cents = Math.round(Number(t.cents ?? Number(t.price) * 100));
    if (!Number.isFinite(cents) || cents < 0 || cents > MAX_CENTS) return { ok: false, error: `The price for "${label}" isn't valid.` };
    const who: Who = t.who === "members" || t.who === "non-members" ? t.who : "anyone";
    const minAge = age(t.minAge), maxAge = age(t.maxAge);
    if ((minAge !== undefined && minAge < 0) || (maxAge !== undefined && maxAge < 0) || (minAge !== undefined && maxAge !== undefined && minAge > maxAge)) return { ok: false, error: `The ages for "${label}" don't make sense.` };
    const validFrom = t.validFrom ? String(t.validFrom).slice(0, 10) : undefined, validTo = t.validTo ? String(t.validTo).slice(0, 10) : undefined;
    if ((validFrom && !isDate(validFrom)) || (validTo && !isDate(validTo)) || (validFrom && validTo && validFrom > validTo)) return { ok: false, error: `The dates for "${label}" don't make sense.` };
    const variantIds = Array.isArray(t.variantIds) ? (t.variantIds as unknown[]).map(String).filter((id) => vIds.has(id)) : [];
    tiers.push({ tierId: typeof t.tierId === "string" && t.tierId ? t.tierId : newId("t"), label, cents, who, ...(minAge !== undefined ? { minAge } : {}), ...(maxAge !== undefined ? { maxAge } : {}), ...(validFrom ? { validFrom } : {}), ...(validTo ? { validTo } : {}), ...(variantIds.length ? { variantIds } : {}) });
  }
  if (!tiers.length) return { ok: false, error: "Add at least one price." };

  const opensAt = b.opensAt ? String(b.opensAt) : undefined, closesAt = b.closesAt ? String(b.closesAt) : undefined;
  if ((opensAt && !isStamp(opensAt)) || (closesAt && !isStamp(closesAt)) || (opensAt && closesAt && Date.parse(opensAt) >= Date.parse(closesAt))) return { ok: false, error: "The order window dates don't make sense." };
  const eventDate = b.eventDate ? String(b.eventDate) : undefined;
  if (kind === "event" && (!eventDate || !isStamp(eventDate))) return { ok: false, error: "Give the event a date." };

  const shipping = kind === "merch" && b.shipping === true;
  const pickup = kind === "event" ? true : b.pickup !== false;
  if (!pickup && !shipping) return { ok: false, error: "Choose pickup, postage, or both." };
  const shippingCents = shipping ? Math.round(Number(b.shippingCents ?? Number(b.shippingFee) * 100) || 0) : 0;
  if (shippingCents < 0 || shippingCents > MAX_CENTS) return { ok: false, error: "The postage fee isn't valid." };
  const maxPerOrder = Math.min(50, Math.max(1, Math.round(Number(b.maxPerOrder) || 10)));
  const images: ProductImage[] = (Array.isArray(b.images) ? (b.images as Record<string, unknown>[]) : []).map((i) => ({ imageId: String(i?.imageId ?? ""), alt: String(i?.alt ?? "").trim().slice(0, 120) })).filter((i) => /^img-[A-Za-z0-9_-]{6,40}$/.test(i.imageId)).slice(0, 6);
  let salePercent: number | null = null;
  if (kind === "merch" && b.onSale === true) {
    salePercent = validSalePercent(b.salePercent);
    if (salePercent === null) return { ok: false, error: "For a sale, enter the discount as a whole number from 1 to 100." };
  }
  const earlyBirds: EarlyBird[] = [];
  if (kind === "event" && Array.isArray(b.earlyBirds)) {
    for (const raw of b.earlyBirds as Record<string, unknown>[]) {
      if (raw?.kind !== "super" && raw?.kind !== "early") continue;
      const pct = raw.percent === "" || raw.percent === undefined || raw.percent === null ? null : validSalePercent(raw.percent);
      const until = String(raw.until ?? "");
      if (pct === null && !until) continue; // left blank: no offer
      if (pct === null || !/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until))) return { ok: false, error: `For ${EARLY_BIRD_LABELS[raw.kind].toLowerCase()}, enter the discount as a whole number from 1 to 100 and the last day it applies.` };
      if (!earlyBirds.some((e) => e.kind === raw.kind)) earlyBirds.push({ kind: raw.kind, percent: pct, until });
    }
  }
  const weightGrams = kind === "merch" ? Math.max(0, Math.min(30000, Math.round(Number(b.weightGrams) || 0))) : 0;

  return { ok: true, value: { kind, name, description, active: b.active !== false, gstCode, categoryId: cat.id, payMode: b.payMode === "on_pickup" ? "on_pickup" : "online", ...(salePercent !== null ? { onSale: true, salePercent } : {}), ...(earlyBirds.length ? { earlyBirds } : {}), ...(kind === "merch" ? { gender: GENDERS.some((g) => g.value === b.gender) ? (b.gender as Gender) : ("unisex" as Gender) } : {}), variants, tiers, ...(opensAt ? { opensAt } : {}), ...(closesAt ? { closesAt } : {}), ...(eventDate ? { eventDate } : {}), ...(b.eventPlace ? { eventPlace: String(b.eventPlace).trim().slice(0, 120) } : {}), pickup, shipping, shippingCents, ...(b.pickupNote ? { pickupNote: String(b.pickupNote).trim().slice(0, 200) } : {}), maxPerOrder, images, weightGrams, ...(cleanPageIds(b.pageIds) ? { pageIds: cleanPageIds(b.pageIds) as string[] } : {}) } };
}

// ── Windows and prices ───────────────────────────────────────────────────────

export type WindowState = "not_yet" | "open" | "closed";
export function windowState(p: Pick<Product, "opensAt" | "closesAt" | "active">, now: Date): WindowState {
  if (!p.active) return "closed";
  if (p.opensAt && now.getTime() < Date.parse(p.opensAt)) return "not_yet";
  if (p.closesAt && now.getTime() > Date.parse(p.closesAt)) return "closed";
  return "open";
}
/** Today in Brisbane, as a date, so an early-bird price ends at the end of the named day for the people buying. */
export const todayBrisbane = (now: Date): string => new Date(now.getTime() + 10 * 3600_000).toISOString().slice(0, 10);

// ── Sale and member discounts ────────────────────────────────────────────────

/** Members who are signed in get this % off merchandise and playing kit at checkout (not event tickets, which have member prices). */
export const MEMBER_DISCOUNT_PERCENT = 10;

/** A price with a whole-number % taken off, rounded to the cent: $45.00 at 10% is $40.50. */
export const salePrice = (cents: number, percent: number): number => Math.round((cents * (100 - percent)) / 100);

/** A sale % is a whole number from 1 to 100. */
export const validSalePercent = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : /^\s*\d{1,3}\s*$/.test(String(v ?? "")) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
};

/** The early-bird offer running today (the biggest %), if any. Only event tickets have them. */
export function activeEarlyBird(p: Pick<Product, "kind" | "earlyBirds">, today: string): EarlyBird | null {
  if (p.kind !== "event") return null;
  return (p.earlyBirds ?? []).filter((e) => today <= e.until).sort((a, b) => b.percent - a.percent)[0] ?? null;
}

export interface LineAmounts { listUnitCents: number; unitCents: number; salePercent: number; earlyBird: EarlyBird | null; memberDiscountCents: number; grossCents: number }
/** What one order line costs: the list price, the sale price, the member discount taken off the sale total, and what is payable. */
export function lineAmounts(p: Pick<Product, "kind" | "onSale" | "salePercent" | "earlyBirds">, listUnitCents: number, qty: number, isMember: boolean, today = todayBrisbane(new Date())): LineAmounts {
  const salePercent = p.onSale && p.salePercent ? p.salePercent : 0;
  const earlyBird = activeEarlyBird(p, today);
  const off = earlyBird ? earlyBird.percent : salePercent;
  const unitCents = off ? salePrice(listUnitCents, off) : listUnitCents;
  const beforeMember = unitCents * qty;
  const memberDiscountCents = isMember && p.kind !== "event" ? Math.round((beforeMember * MEMBER_DISCOUNT_PERCENT) / 100) : 0;
  return { listUnitCents, unitCents, salePercent, earlyBird, memberDiscountCents, grossCents: beforeMember - memberDiscountCents };
}

export interface Buyer { isMember: boolean; age?: number }

/** Whether a price tier applies to this buyer, size and day. */
export function tierApplies(t: Tier, variantId: string, buyer: Buyer, today: string): boolean {
  if (t.variantIds && !t.variantIds.includes(variantId)) return false;
  if (t.who === "members" && !buyer.isMember) return false;
  if (t.who === "non-members" && buyer.isMember) return false;
  if (t.validFrom && today < t.validFrom) return false;
  if (t.validTo && today > t.validTo) return false;
  if ((t.minAge !== undefined || t.maxAge !== undefined)) {
    if (buyer.age === undefined) return false;
    if (t.minAge !== undefined && buyer.age < t.minAge) return false;
    if (t.maxAge !== undefined && buyer.age > t.maxAge) return false;
  }
  return true;
}
/** The cheapest tier that applies, or null when none do. */
export function bestTier(p: Pick<Product, "tiers">, variantId: string, buyer: Buyer, today: string): Tier | null {
  return p.tiers.filter((t) => tierApplies(t, variantId, buyer, today)).sort((a, b) => a.cents - b.cents)[0] ?? null;
}

// ── Pricing an order ─────────────────────────────────────────────────────────

export interface OrderLineInput { productId: string; variantId: string; qty: number; dob?: string } // dob: date of birth of the person this line is for, needed for age-based prices
export interface PricedLine { productId: string; variantId: string; productName: string; variantLabel: string; tierId: string; tierLabel: string; qty: number; unitCents: number; grossCents: number; gstCents: number; listUnitCents?: number; salePercent?: number; earlyBirdKind?: EarlyBird["kind"]; earlyBirdPercent?: number; memberDiscountCents?: number; dob?: string; age?: number; ageBased: boolean; categoryId: string; gstCode: GstCode }
export type Fulfilment = "pickup" | "ship";
export interface Priced { lines: PricedLine[]; memberDiscountCents?: number; shippingCents: number; shippingGstCents: number; subtotalCents: number; totalCents: number; gstCents: number; payMode: PayMode }

export function priceOrder(inputs: OrderLineInput[], products: Map<string, Product>, buyer: { isMember: boolean; signedIn?: boolean }, fulfilment: Fulfilment, now: Date, opts: { shippingCents?: number } = {}): Checked<Priced> {
  if (!inputs.length) return { ok: false, error: "Your order is empty." };
  if (inputs.length > 30) return { ok: false, error: "That is too many different items for one order." };
  const today = todayBrisbane(now);
  const lines: PricedLine[] = [];
  const qtyByProduct = new Map<string, number>();
  const used: Product[] = [];
  for (const i of inputs) {
    const p = products.get(i.productId);
    if (!p) return { ok: false, error: "One of the items is no longer available." };
    const ws = windowState(p, now);
    if (ws !== "open") return { ok: false, error: `${p.name} ${ws === "not_yet" ? "isn't open for orders yet" : "is closed for orders"}.` };
    const v = p.variants.find((x) => x.variantId === i.variantId);
    if (!v) return { ok: false, error: `Choose an option for ${p.name}.` };
    const qty = Math.round(Number(i.qty));
    if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: `Choose how many of ${p.name} ${v.label}.` };
    qtyByProduct.set(p.productId, (qtyByProduct.get(p.productId) ?? 0) + qty);
    if ((qtyByProduct.get(p.productId) ?? 0) > p.maxPerOrder) return { ok: false, error: `You can order up to ${p.maxPerOrder} of ${p.name} at a time.` };
    // Age is worked out from the date of birth, on the day of the event (or today for merchandise).
    const refDate = p.kind === "event" && p.eventDate ? p.eventDate.slice(0, 10) : today;
    let a: number | undefined;
    if (i.dob) {
      if (!isDate(i.dob) || i.dob > today) return { ok: false, error: `Check the date of birth entered for ${p.name} ${v.label}.` };
      a = ageOn(i.dob, refDate);
      if (a > 120) return { ok: false, error: `Check the date of birth entered for ${p.name} ${v.label}.` };
    }
    const tier = bestTier(p, v.variantId, { isMember: buyer.isMember, age: a }, today);
    if (!tier) {
      // No price without an age: ask for it when an age-based price exists for this option.
      const ageBased = a === undefined && p.tiers.some((t) => (t.minAge !== undefined || t.maxAge !== undefined) && (!t.variantIds || t.variantIds.includes(v.variantId)));
      return { ok: false, error: ageBased ? `Enter the date of birth of the person for ${p.name} ${v.label}.` : `${p.name} ${v.label} isn't available at a price for you${p.tiers.some((t) => t.who === "members") && !buyer.isMember ? ". Members may be able to order it" : ""}.` };
    }
    const amt = lineAmounts(p, tier.cents, qty, buyer.isMember, today);
    const gross = amt.grossCents;
    lines.push({ productId: p.productId, variantId: v.variantId, productName: p.name, variantLabel: v.label, tierId: tier.tierId, tierLabel: tier.label, qty, unitCents: amt.unitCents, grossCents: gross, gstCents: gstOf(gross, p.gstCode), listUnitCents: amt.listUnitCents, ...(amt.salePercent ? { salePercent: amt.salePercent } : {}), ...(amt.earlyBird ? { earlyBirdKind: amt.earlyBird.kind, earlyBirdPercent: amt.earlyBird.percent } : {}), ...(amt.memberDiscountCents ? { memberDiscountCents: amt.memberDiscountCents } : {}), ...(i.dob ? { dob: i.dob } : {}), ...(a !== undefined ? { age: a } : {}), ageBased: tier.minAge !== undefined || tier.maxAge !== undefined, categoryId: p.categoryId, gstCode: p.gstCode });
    if (!used.includes(p)) used.push(p);
  }
  let shippingCents = 0, shippingGstCents = 0;
  if (fulfilment === "ship") {
    if (used.some((p) => !p.shipping)) return { ok: false, error: "Something in your order can only be collected." };
    const dear = used.reduce((a, b) => (b.shippingCents > a.shippingCents ? b : a));
    shippingCents = opts.shippingCents ?? dear.shippingCents; shippingGstCents = gstOf(shippingCents, dear.gstCode);
  } else if (used.some((p) => !p.pickup)) return { ok: false, error: "Something in your order can only be posted." };
  const subtotalCents = lines.reduce((s, l) => s + l.grossCents, 0);
  const payMode: PayMode = used.every((p) => p.payMode === "online") ? "online" : "on_pickup";
  return { ok: true, value: { lines, memberDiscountCents: lines.reduce((m, l) => m + (l.memberDiscountCents ?? 0), 0), shippingCents, shippingGstCents, subtotalCents, totalCents: subtotalCents + shippingCents, gstCents: lines.reduce((s, l) => s + l.gstCents, 0) + shippingGstCents, payMode } };
}

export interface Address { name: string; line1: string; suburb: string; state: string; postcode: string }
export function validAddress(a: unknown): Checked<Address> {
  const o = (a ?? {}) as Record<string, unknown>;
  const v = { name: String(o.name ?? "").trim().slice(0, 100), line1: String(o.line1 ?? "").trim().slice(0, 120), suburb: String(o.suburb ?? "").trim().slice(0, 60), state: String(o.state ?? "").trim().toUpperCase().slice(0, 3), postcode: String(o.postcode ?? "").trim() };
  if (!v.name || !v.line1 || !v.suburb || !/^[A-Z]{2,3}$/.test(v.state) || !/^\d{4}$/.test(v.postcode)) return { ok: false, error: "Enter the full postal address, including a 4-digit postcode." };
  return { ok: true, value: v };
}

export interface Contact { name: string; email: string; phone?: string }
export function validContact(c: unknown): Checked<Contact> {
  const o = (c ?? {}) as Record<string, unknown>;
  const name = String(o.name ?? "").trim().slice(0, 100), email = String(o.email ?? "").trim().toLowerCase().slice(0, 160), phone = String(o.phone ?? "").trim().slice(0, 30) || undefined;
  if (!name) return { ok: false, error: "Enter your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: "Enter a valid email address." };
  return { ok: true, value: { name, email, ...(phone ? { phone } : {}) } };
}

/** What the payment record's lines look like for this order (dollars, as the existing fee payments store them). */
export function paymentLines(priced: Priced, scope: { type: "club" | "association"; id: string }, clubId?: string) {
  const base = scope.type === "club" ? { type: "merchandise", clubId: scope.id } : { type: "association", associationId: scope.id, ...(clubId ? { clubId } : {}) };
  const out = priced.lines.map((l) => ({ ...base, name: `${l.productName} (${l.variantLabel}, ${l.tierLabel}) x${l.qty}${l.salePercent ? `, ${l.salePercent}% off sale` : ""}${l.earlyBirdPercent && l.earlyBirdKind ? `, ${EARLY_BIRD_LABELS[l.earlyBirdKind].toLowerCase()} ${l.earlyBirdPercent}% off` : ""}${l.memberDiscountCents ? `, member discount ${MEMBER_DISCOUNT_PERCENT}%` : ""}`, amount: l.grossCents / 100, gstIncluded: l.gstCode === "GST", categoryId: l.categoryId }));
  if (priced.shippingCents > 0) out.push({ ...base, name: "Postage", amount: priced.shippingCents / 100, gstIncluded: priced.shippingGstCents > 0, categoryId: priced.lines[0].categoryId });
  return out;
}

/** The stock each variant needs, summed (a variant may appear on more than one line). */
export function stockNeeds(lines: Pick<PricedLine, "productId" | "variantId" | "qty">[]): { productId: string; variantId: string; qty: number }[] {
  const m = new Map<string, { productId: string; variantId: string; qty: number }>();
  for (const l of lines) { const k = `${l.productId}|${l.variantId}`; const c = m.get(k); if (c) c.qty += l.qty; else m.set(k, { productId: l.productId, variantId: l.variantId, qty: l.qty }); }
  return [...m.values()];
}

/** Whole years between a date of birth and a day. */
export function ageOn(dob: string, day: string): number {
  let a = Number(day.slice(0, 4)) - Number(dob.slice(0, 4));
  if (day.slice(5) < dob.slice(5)) a -= 1;
  return a;
}

/** Total weight of an order's items, in grams. */
export function orderWeight(inputs: Pick<OrderLineInput, "productId" | "qty">[], products: Map<string, Product>): number {
  return inputs.reduce((sum, i) => sum + (products.get(i.productId)?.weightGrams ?? 0) * Math.max(0, Math.round(Number(i.qty)) || 0), 0);
}
