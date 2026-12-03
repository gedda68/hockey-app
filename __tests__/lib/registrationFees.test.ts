import { describe, expect, it } from "vitest";
import { payable, primaryUserRole, quoteFor, roleKind } from "@/lib/registration/fees";
import type { Level } from "@/lib/registrations/pricing";

const fee = (feeId: string, name: string, amount: number, cats: string[], extra = {}) => ({ feeId, name, amount, gstIncluded: true, isActive: true, appliesTo: { ageCategories: cats }, ...extra });
const levels: Level[] = [
  { kind: "club", id: "chc", name: "CHC", fees: [fee("j", "Junior registration", 20, ["junior"]), fee("s", "Senior registration", 100, ["senior"]), fee("v", "Volunteer", 0, ["volunteer"])] },
  { kind: "association", id: "bha", name: "BHA", hierarchyLevel: 1, fees: [fee("aj", "BHA junior", 15, ["junior"]), fee("as", "BHA senior", 60, ["senior"])] },
];

describe("what the member does decides the fee", () => {
  it("maps the club's own role names", () => {
    expect(roleKind("Goalkeeper")).toBe("player");
    expect(roleKind("Referee")).toBe("umpire");
    expect(roleKind("Head Coach")).toBe("coach");
    expect(roleKind("Canteen helper")).toBe("volunteer");
    expect(primaryUserRole(["volunteer", "coach"])).toBe("coach");
    expect(primaryUserRole(["coach", "player"])).toBe("player");
    expect(primaryUserRole([])).toBe("member");
  });
  it("a senior player pays the club and the association", () => {
    const q = quoteFor(levels, { kinds: ["player"], dateOfBirth: "1990-05-05", season: 2027 });
    expect(q.category).toBe("senior");
    expect(payable(q, undefined).totalDollars).toBe(160);
  });
  it("a junior player pays the junior fees, by age in the season year", () => {
    const q = quoteFor(levels, { kinds: ["player"], dateOfBirth: "2012-05-05", season: 2027 });
    expect(q.category).toBe("junior");
    expect(payable(q, undefined).totalDollars).toBe(35);
  });
  it("a volunteer who does not play pays only the club's volunteer fee", () => {
    const q = quoteFor(levels, { kinds: ["volunteer"], dateOfBirth: "1980-01-01", season: 2027 });
    expect(q.category).toBe("volunteer");
    expect(payable(q, undefined).totalDollars).toBe(0);
  });
  it("association fees always count; a member can drop only club fees they were offered", () => {
    const q = quoteFor(levels, { kinds: ["player"], dateOfBirth: "1990-05-05", season: 2027 });
    expect(q.lines.filter((l) => l.selectable).map((l) => l.type)).toEqual(["club"]);
    expect(payable(q, []).totalDollars).toBe(60);
    expect(payable(q, ["club-chc-s", "club-chc-bogus"]).totalDollars).toBe(160);
  });
});
