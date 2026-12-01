// lib/shop/auspost.ts — optional live postage from Australia Post's Postage Assessment Calculator.
//   AUSPOST_API_KEY   from https://developers.auspost.com.au (free). When it is missing the rate table is used.
import type { AusPostSettings } from "@/lib/shop/postage";

export const isAusPostConfigured = (): boolean => Boolean(process.env.AUSPOST_API_KEY?.trim());
const MAX_GRAMS = 22_000;

/** Cheapest regular parcel price in cents, or an error message. Never throws. */
export async function quoteAusPost(s: AusPostSettings, toPostcode: string, grams: number): Promise<{ ok: true; cents: number } | { ok: false; error: string }> {
  if (!isAusPostConfigured()) return { ok: false, error: "Australia Post isn't set up." };
  if (!/^\d{4}$/.test(toPostcode)) return { ok: false, error: "Enter a 4-digit postcode." };
  if (grams > MAX_GRAMS) return { ok: false, error: "This order is too heavy for one parcel." };
  const q = new URLSearchParams({ from_postcode: s.fromPostcode, to_postcode: toPostcode, length: String(s.lengthCm), width: String(s.widthCm), height: String(s.heightCm), weight: (Math.max(grams, 100) / 1000).toFixed(2), service_code: "AUS_PARCEL_REGULAR" });
  try {
    const r = await fetch(`https://digitalapi.auspost.com.au/postage/parcel/domestic/calculate.json?${q}`, { headers: { "AUTH-KEY": process.env.AUSPOST_API_KEY!.trim() }, signal: AbortSignal.timeout(6000) });
    const j = (await r.json().catch(() => ({}))) as { postage_result?: { total_cost?: string }; error?: { errorMessage?: string } };
    const cost = Number(j.postage_result?.total_cost);
    if (!r.ok || !Number.isFinite(cost)) return { ok: false, error: j.error?.errorMessage ?? "Australia Post couldn't price this parcel." };
    return { ok: true, cents: Math.round(cost * 100) };
  } catch {
    return { ok: false, error: "Australia Post didn't answer." };
  }
}
