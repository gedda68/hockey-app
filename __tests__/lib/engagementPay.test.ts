import { describe, it, expect } from "vitest";
import { daysInSpan, tournamentCosts, totalOf, validCosts, validFees, levyPerPlayerCents } from "@/lib/officiating/engagementPay";

describe("tournament official pay", () => {
  it("counts the days of a tournament inclusively", () => {
    expect(daysInSpan({ fromDay: "2026-07-10", toDay: "2026-07-14" })).toBe(5);
    expect(daysInSpan({ fromDay: "2026-07-10", toDay: "2026-07-10" })).toBe(1);
    expect(daysInSpan(null)).toBe(0);
  });
  it("pays the same daily fee plus per diem, whatever the role", () => {
    const c = tournamentCosts({ dailyFeeCents: 10000, perDiemCentsPerDay: 6000 }, 5);
    expect(c.perDiemCents).toBe(30000);
    expect(totalOf(c)).toBe(5 * 10000 + 30000);
  });
  it("keeps claims already entered when refreshed", () => {
    const c = tournamentCosts({ dailyFeeCents: 10000, perDiemCentsPerDay: 6000 }, 5, { days: 4, travelCents: 25000, accommodationCents: 40000 });
    expect(c.days).toBe(4);
    expect(c.perDiemCents).toBe(24000);
    expect(totalOf(c)).toBe(4 * 10000 + 24000 + 25000 + 40000);
  });
  it("validates fees and costs", () => {
    expect(validFees({ dailyFeeCents: 10000, perDiemCentsPerDay: 0 }).ok).toBe(true);
    expect(validFees({ dailyFeeCents: -1 }).ok).toBe(false);
    expect(validCosts({ travelCents: 100 }).ok).toBe(true);
    expect(validCosts({ travelCents: 1.5 }).ok).toBe(false);
    expect(validCosts({ days: 100 }).ok).toBe(false);
  });
  it("works out the levy per representing player, rounded up", () => {
    expect(levyPerPlayerCents(100000, 30)).toBe(3334);
    expect(levyPerPlayerCents(100000, 0)).toBe(0);
  });
});
