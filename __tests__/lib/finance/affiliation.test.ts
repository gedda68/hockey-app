import { describe, expect, it } from "vitest";
import { ageDateFor, ageGroupOf, amountDueCents, baseFeeCents, dueDateFor, latePct, reminderStage } from "@/lib/finance/affiliation";

describe("affiliation fee rules", () => {
  it("works the example out: 100 juniors at $10, 100 seniors at $20, 100 masters at $15 is $4,500", () => {
    expect(baseFeeCents({ junior: 100, senior: 100, masters: 100 }, { juniorCents: 1000, seniorCents: 2000, mastersCents: 1500 })).toBe(450_000);
  });
  it("is due on 30 June of the year", () => expect(dueDateFor(2027)).toBe("2027-06-30"));

  it("groups by age on 31 December of the year: under 18 junior, over 60 masters, else senior", () => {
    expect(ageDateFor(2027)).toBe("2027-12-31");
    const g = (dob: string) => ageGroupOf(dob, "2027-12-31").group;
    expect(g("2010-01-01")).toBe("junior"); // 17 on 31 Dec
    expect(g("2009-12-31")).toBe("senior"); // turns 18 on 31 Dec
    expect(g("2009-07-01")).toBe("senior"); // 18 by 31 Dec even though 17 on 30 June
    expect(g("1966-12-31")).toBe("masters"); // 61 on 31 Dec
    expect(g("1967-01-01")).toBe("senior"); // 60
    expect(g("1966-07-01")).toBe("masters"); // 61 by 31 Dec even though 60 on 30 June
  });
  it("counts an unknown date of birth as a senior and says so", () => {
    expect(ageGroupOf(undefined, "2027-12-31")).toEqual({ group: "senior", unknown: true });
    expect(ageGroupOf("nonsense", "2027-12-31")).toEqual({ group: "senior", unknown: true });
  });

  it("adds nothing on the day, 5% for up to 7 days late, 10% after that (not both)", () => {
    expect(latePct("2027-06-30", "2027-06-30")).toBe(0);
    expect(latePct("2027-06-30", "2027-07-01")).toBe(5);
    expect(latePct("2027-06-30", "2027-07-07")).toBe(5);
    expect(latePct("2027-06-30", "2027-07-08")).toBe(10);
    expect(amountDueCents(450_000, "2027-06-30", "2027-07-03")).toEqual({ amountCents: 472_500, pct: 5, surchargeCents: 22_500 });
    expect(amountDueCents(450_000, "2027-06-30", "2027-08-01").amountCents).toBe(495_000);
  });

  it("reminds 30 and 7 days before and 7 days after, once each, and not before 30 days out", () => {
    const due = "2027-06-30";
    expect(reminderStage(due, "2027-05-30", 0)).toBeNull();
    expect(reminderStage(due, "2027-05-31", 0)).toBe(1);
    expect(reminderStage(due, "2027-05-31", 1)).toBeNull();
    expect(reminderStage(due, "2027-06-23", 1)).toBe(2);
    expect(reminderStage(due, "2027-07-07", 2)).toBe(3);
    expect(reminderStage(due, "2027-07-07", 3)).toBeNull();
    expect(reminderStage(due, "2027-07-10", 0)).toBe(3); // a missed run catches up with the latest one only
  });
});
