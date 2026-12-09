import { describe, expect, it } from "vitest";
import { priceUmpireForMatch, previewUmpirePaymentsForFixture } from "@/lib/officiating/umpireMatchPayment";
import { guestUmpireIds } from "@/lib/officiating/resolveUmpireDisplay";

const rates = [
  { qualificationTier: "level2", matchLevel: "league", amountCents: 8000, currency: "AUD" },
  { qualificationTier: "level2", matchLevel: "finals", amountCents: 12000, currency: "AUD" },
  { qualificationTier: "level1", matchLevel: "league", amountCents: 6000, currency: "AUD" },
];

describe("priceUmpireForMatch", () => {
  it("pays the matrix fee for an ordinary match", () => {
    expect(priceUmpireForMatch({ rates, qualificationTier: "level2", matchLevel: "league" })?.amountCents).toBe(8000);
  });
  it("uses the finals fee from the matrix when there is one", () => {
    const p = priceUmpireForMatch({ rates, qualificationTier: "level2", matchLevel: "finals", loadings: { finalsLoadingPercent: 50 } });
    expect(p?.amountCents).toBe(12000);
    expect(p?.finalsCents).toBe(0);
  });
  it("raises the regular fee by the finals loading when the matrix has no finals fee", () => {
    const p = priceUmpireForMatch({ rates, qualificationTier: "level1", matchLevel: "grand final", loadings: { finalsLoadingPercent: 25 } });
    expect(p?.baseAmountCents).toBe(7500);
    expect(p?.finalsCents).toBe(1500);
  });
  it("adds the guest percentage and flat fee only for guests", () => {
    const loadings = { guestLoadingPercent: 10, guestFlatFeeCents: 2000 };
    expect(priceUmpireForMatch({ rates, qualificationTier: "level2", matchLevel: "league", guest: true, loadings })?.amountCents).toBe(8000 + 800 + 2000);
    expect(priceUmpireForMatch({ rates, qualificationTier: "level2", matchLevel: "league", guest: false, loadings })?.amountCents).toBe(8000);
  });
  it("stacks finals and guest loadings on the base fee", () => {
    const p = priceUmpireForMatch({ rates, qualificationTier: "level1", matchLevel: "final", guest: true, loadings: { finalsLoadingPercent: 50, guestLoadingPercent: 10, guestFlatFeeCents: 0 } });
    expect(p?.baseAmountCents).toBe(9000);
    expect(p?.amountCents).toBe(9900);
  });
  it("reports no price when nothing matches", () => {
    expect(priceUmpireForMatch({ rates, qualificationTier: "level9", matchLevel: "league" })).toBeNull();
  });
});

describe("guest umpires", () => {
  it("are those registered elsewhere but not with the host association", () => {
    const homes = new Map([
      ["U1", [{ associationId: "bha", personId: "m1" }]],
      ["U2", [{ associationId: "gha", personId: "m2" }]],
      ["U3", [{ associationId: "gha", personId: "m3" }, { associationId: "bha", personId: "m3" }]],
    ]);
    expect([...guestUmpireIds(homes, "bha")]).toEqual(["U2"]);
  });
  it("flags guest lines in a preview", () => {
    const lines = previewUmpirePaymentsForFixture({ rates, defaultCurrency: "AUD", matchLevel: "league", defaultQualificationTier: "level2", umpires: [{ umpireId: "U1" }, { umpireId: "U2" }], guestUmpireIds: new Set(["U2"]), loadings: { guestLoadingPercent: 10 } });
    expect(lines.map((l) => [l.umpireId, l.guest, l.amountCents])).toEqual([["U1", false, 8000], ["U2", true, 8800]]);
  });
});
