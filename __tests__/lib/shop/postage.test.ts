import { afterEach, describe, expect, it, vi } from "vitest";
import { quotePostage, validRates, type Rates } from "@/lib/shop/postage";
import { quoteAusPost } from "@/lib/shop/auspost";

const rates: Rates = { zones: [
  { label: "Queensland", states: ["QLD"], bands: [{ upToGrams: 500, cents: 900 }, { upToGrams: 1000, cents: 1200 }, { upToGrams: 5000, cents: 1800 }], perExtraKgCents: 300 },
  { label: "Rest of Australia", states: [], bands: [{ upToGrams: 500, cents: 1300 }, { upToGrams: 5000, cents: 2200 }] },
] };

describe("quotePostage", () => {
  it("uses the band the weight falls in, for the zone the state is in", () => {
    expect(quotePostage(rates, 0, "QLD")).toEqual({ ok: true, value: 900 });
    expect(quotePostage(rates, 500, "qld")).toEqual({ ok: true, value: 900 });
    expect(quotePostage(rates, 501, "QLD")).toEqual({ ok: true, value: 1200 });
    expect(quotePostage(rates, 3000, "NSW")).toEqual({ ok: true, value: 2200 });
  });
  it("adds the extra-kilogram price above the top band, or says it is too heavy", () => {
    expect(quotePostage(rates, 6500, "QLD")).toEqual({ ok: true, value: 1800 + 2 * 300 });
    expect(quotePostage(rates, 9000, "NSW").ok).toBe(false);
  });
  it("won't post where there is no zone", () => {
    const r = quotePostage({ zones: [rates.zones[0]] }, 100, "WA");
    expect(r).toMatchObject({ ok: false });
  });
});

describe("validRates", () => {
  const good = { zones: [{ label: "QLD", states: "qld, nsw", bands: [{ upToGrams: 1000, price: 12 }, { upToGrams: 500, price: 9 }], perExtraKg: 3 }, { label: "Else", states: "", bands: [{ upToGrams: 500, price: 15 }] }], auspost: { fromPostcode: "4000", lengthCm: 30, widthCm: 20, heightCm: 10 } };
  it("accepts good rates, sorts the bands and converts dollars", () => {
    const r = validRates(good);
    expect(r.ok && r.value.zones[0]).toEqual({ label: "QLD", states: ["QLD", "NSW"], bands: [{ upToGrams: 500, cents: 900 }, { upToGrams: 1000, cents: 1200 }], perExtraKgCents: 300 });
    expect(r.ok && r.value.auspost?.fromPostcode).toBe("4000");
  });
  it("rejects bad rates", () => {
    for (const bad of [{ zones: [{ label: "x", states: "ZZ", bands: [{ upToGrams: 1, price: 1 }] }] }, { zones: [{ label: "x", bands: [] }] }, { zones: [{ label: "x", bands: [{ upToGrams: 0, price: 1 }] }] }, { zones: [{ label: "x", bands: [{ upToGrams: 5, price: 1 }, { upToGrams: 5, price: 2 }] }] }, { zones: [{ label: "a", bands: [{ upToGrams: 5, price: 1 }] }, { label: "b", bands: [{ upToGrams: 5, price: 1 }] }] }, { ...good, auspost: { fromPostcode: "40", lengthCm: 1, widthCm: 1, heightCm: 1 } }, { ...good, auspost: { fromPostcode: "4000", lengthCm: 500, widthCm: 1, heightCm: 1 } }])
      expect(validRates(bad).ok).toBe(false);
  });
});

describe("Australia Post", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const s = { fromPostcode: "4000", lengthCm: 30, widthCm: 20, heightCm: 10 };
  it("does nothing without a key", async () => { expect(await quoteAusPost(s, "2000", 500)).toMatchObject({ ok: false }); });
  it("returns the price in cents and sends the weight in kilograms", async () => {
    vi.stubEnv("AUSPOST_API_KEY", "k");
    const f = vi.fn(async () => new Response(JSON.stringify({ postage_result: { total_cost: "12.35" } })));
    vi.stubGlobal("fetch", f);
    expect(await quoteAusPost(s, "2000", 750)).toEqual({ ok: true, cents: 1235 });
    const [url, init] = f.mock.calls[0] as unknown as [string, { headers: Record<string, string> }];
    expect(url).toContain("weight=0.75");
    expect(url).toContain("to_postcode=2000");
    expect(init.headers["AUTH-KEY"]).toBe("k");
  });
  it("reports failures without throwing", async () => {
    vi.stubEnv("AUSPOST_API_KEY", "k");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await quoteAusPost(s, "2000", 500)).toMatchObject({ ok: false });
    expect(await quoteAusPost(s, "20", 500)).toMatchObject({ ok: false });
    expect(await quoteAusPost(s, "2000", 30000)).toMatchObject({ ok: false });
  });
});
