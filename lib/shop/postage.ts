// lib/shop/postage.ts — working out postage from the weight of an order: a rate table per organisation (weight bands,
// optionally different by state), with Australia Post's live calculator as an optional extra (see auspost.ts).

export interface Band { upToGrams: number; cents: number }
export interface Zone { label: string; states: string[]; bands: Band[]; perExtraKgCents?: number } // states empty = everywhere else
export interface AusPostSettings { fromPostcode: string; lengthCm: number; widthCm: number; heightCm: number }
export interface Rates { zones: Zone[]; auspost?: AusPostSettings }

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const STATES = ["QLD", "NSW", "VIC", "SA", "WA", "TAS", "NT", "ACT"];

export function validRates(b: Record<string, unknown>): Checked<Rates> {
  const zones: Zone[] = [];
  for (const z of Array.isArray(b.zones) ? (b.zones as Record<string, unknown>[]) : []) {
    const label = String(z?.label ?? "").trim().slice(0, 60);
    if (!label) continue;
    const states = (Array.isArray(z.states) ? (z.states as unknown[]) : String(z.states ?? "").split(/[,\s]+/)).map((s) => String(s).trim().toUpperCase()).filter(Boolean);
    if (states.some((s) => !STATES.includes(s))) return { ok: false, error: `"${label}": states must be ${STATES.join(", ")}.` };
    const bands: Band[] = [];
    for (const bd of Array.isArray(z.bands) ? (z.bands as Record<string, unknown>[]) : []) {
      const upToGrams = Math.round(Number(bd?.upToGrams)), cents = Math.round(Number(bd?.cents ?? Number(bd?.price) * 100));
      if (!Number.isFinite(upToGrams) || upToGrams <= 0 || upToGrams > 100_000 || !Number.isFinite(cents) || cents < 0 || cents > 1_000_000) return { ok: false, error: `"${label}": each weight band needs a weight and a price.` };
      bands.push({ upToGrams, cents });
    }
    if (!bands.length) return { ok: false, error: `"${label}" needs at least one weight band.` };
    bands.sort((a, b2) => a.upToGrams - b2.upToGrams);
    if (new Set(bands.map((x) => x.upToGrams)).size !== bands.length) return { ok: false, error: `"${label}" has two bands with the same weight.` };
    const extra = z.perExtraKgCents === undefined && z.perExtraKg === undefined ? undefined : Math.round(Number(z.perExtraKgCents ?? Number(z.perExtraKg) * 100));
    if (extra !== undefined && (!Number.isFinite(extra) || extra < 0)) return { ok: false, error: `"${label}": the price per extra kilogram isn't valid.` };
    zones.push({ label, states, bands, ...(extra ? { perExtraKgCents: extra } : {}) });
  }
  if (zones.filter((z) => z.states.length === 0).length > 1) return { ok: false, error: "Only one zone can cover everywhere else." };
  const a = (b.auspost ?? null) as Record<string, unknown> | null;
  let auspost: AusPostSettings | undefined;
  if (a && String(a.fromPostcode ?? "").trim()) {
    const fromPostcode = String(a.fromPostcode).trim();
    const dims = [a.lengthCm, a.widthCm, a.heightCm].map((n) => Number(n));
    if (!/^\d{4}$/.test(fromPostcode)) return { ok: false, error: "The postcode you post from is 4 digits." };
    if (dims.some((d) => !Number.isFinite(d) || d < 1 || d > 105)) return { ok: false, error: "Parcel sizes are 1 to 105 centimetres." };
    auspost = { fromPostcode, lengthCm: dims[0], widthCm: dims[1], heightCm: dims[2] };
  }
  return { ok: true, value: { zones, ...(auspost ? { auspost } : {}) } };
}

/** Postage for an order of this weight to this state, from the rate table. */
export function quotePostage(rates: Pick<Rates, "zones">, grams: number, state: string): Checked<number> {
  const st = state.trim().toUpperCase();
  const zone = rates.zones.find((z) => z.states.includes(st)) ?? rates.zones.find((z) => z.states.length === 0);
  if (!zone) return { ok: false, error: `We don't post to ${st || "that state"}. Please collect instead.` };
  const g = Math.max(0, grams);
  const band = zone.bands.find((b) => g <= b.upToGrams);
  if (band) return { ok: true, value: band.cents };
  const top = zone.bands[zone.bands.length - 1];
  if (zone.perExtraKgCents === undefined) return { ok: false, error: "This order is too heavy to post. Please collect it, or split it into smaller orders." };
  return { ok: true, value: top.cents + Math.ceil((g - top.upToGrams) / 1000) * zone.perExtraKgCents };
}
