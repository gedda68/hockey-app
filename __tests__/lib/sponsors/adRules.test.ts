import { describe, it, expect } from "vitest";
import { blockedFor, cleanBlocked } from "@/lib/sponsors/adRules";
import { sponsorGroups } from "@/lib/sponsors/groups";

const assocs = new Map<string, Record<string, unknown>>([
  ["state", { associationId: "state", name: "State", adRules: { blockedCategories: ["gambling"] } }],
  ["region", { associationId: "region", name: "Region", parentAssociationId: "state", adRules: { blockedCategories: ["tobacco", "junk"] }, branding: { partners: [{ name: "Beer Co", category: "alcohol" }] } }],
]);

describe("association advertising rules", () => {
  it("keeps only the four known kinds", () => {
    expect(cleanBlocked(["tobacco", "junk", "alcohol"])).toEqual(["alcohol", "tobacco"]);
    expect(cleanBlocked("x")).toEqual([]);
  });
  it("collects what this association and every one above it blocks", () => {
    expect([...blockedFor("region", assocs as never)].sort()).toEqual(["gambling", "tobacco"]);
    expect([...blockedFor("state", assocs as never)]).toEqual(["gambling"]);
    expect(blockedFor(undefined, assocs as never).size).toBe(0);
  });
  it("survives a loop in the data", () => {
    const loop = new Map([["a", { associationId: "a", parentAssociationId: "b", adRules: { blockedCategories: ["alcohol"] } }], ["b", { associationId: "b", parentAssociationId: "a" }]]);
    expect([...blockedFor("a", loop as never)]).toEqual(["alcohol"]);
  });
  it("keeps blocked kinds off an adult's sponsor bar, at the club and association levels, and leaves other sponsors alone", () => {
    const club = { id: "c1", name: "Club", parentAssociationId: "region", publicPartners: [{ name: "Bet365ish", category: "gambling" }, { name: "Cafe" }, { name: "Smokes", category: "tobacco" }, { name: "Brewery", category: "alcohol" }] };
    const names = (adult: boolean) => sponsorGroups(club, assocs as never, 4, adult).flatMap((g) => g.partners.map((p) => p.name));
    expect(names(true)).toEqual(["Cafe", "Brewery", "Beer Co"]);
    expect(names(false)).toEqual(["Cafe"]);
  });
  it("keeps slots pointing at the right sponsor after blocking", () => {
    const club = { id: "c1", parentAssociationId: "state", publicPartners: [{ name: "Bet", category: "gambling" }, { name: "Cafe" }] };
    expect(sponsorGroups(club, assocs as never, 4, true)[0].partners).toMatchObject([{ name: "Cafe", slot: 1 }]);
  });
});
