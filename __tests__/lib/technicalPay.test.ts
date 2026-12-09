import { describe, it, expect } from "vitest";
import { techRateFor, validTechRates } from "@/lib/officiating/technicalPay";
import { heldLevel } from "@/lib/officiating/payTier";
import { eligibleForReprice } from "@/lib/officiating/repricePayLines";

const ladder = [{ key: "l1", label: "Level 1", rank: 1 }, { key: "l2", label: "Level 2", rank: 2 }];
const rates = [{ roleKey: "timing-judge", qualificationTier: "Level 2", amountCents: 6000 }, { roleKey: "timing-judge", qualificationTier: "any", amountCents: 3000 }];

describe("technical pay", () => {
  it("uses the level's rate, else the 'any' rate, else none", () => {
    expect(techRateFor(rates, "timing-judge", "level 2")?.amountCents).toBe(6000);
    expect(techRateFor(rates, "timing-judge", "community")?.amountCents).toBe(3000);
    expect(techRateFor(rates, "videographer", "Level 2")).toBeNull();
  });
  it("validates rates", () => {
    expect(validTechRates([{ roleKey: "timing-judge", qualificationTier: "any", amountCents: 100 }], ["timing-judge"]).ok).toBe(true);
    expect(validTechRates([{ roleKey: "x", qualificationTier: "any", amountCents: 100 }], ["timing-judge"]).ok).toBe(false);
    expect(validTechRates([{ roleKey: "timing-judge", qualificationTier: "any", amountCents: -1 }], ["timing-judge"]).ok).toBe(false);
    expect(validTechRates([{ roleKey: "timing-judge", qualificationTier: "any", amountCents: 1.5 }], ["timing-judge"]).ok).toBe(false);
  });
  it("holds the technical level only from technical credentials", () => {
    const now = new Date("2026-06-01");
    const creds = [
      { kind: "umpire", status: "verified", levelKey: "l2" },
      { kind: "technical", status: "verified", levelKey: "l1" },
    ] as never;
    expect(heldLevel(creds, ladder, now, "technical")?.key).toBe("l1");
    expect(heldLevel(creds, ladder, now)?.key).toBe("l2");
  });
  it("technical lines are eligible for re-pricing like umpire lines", () => {
    expect(eligibleForReprice({ status: "pending", auto: true, amountCents: 100, duty: "technical" })).toBe(true);
  });
});
