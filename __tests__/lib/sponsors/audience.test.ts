import { describe, it, expect } from "vitest";
import { normalizePublicPartners } from "@/lib/tenant/tenantPartners";
import { forViewer, sponsorGroups } from "@/lib/sponsors/groups";

const rows = [
  { name: "Local Cafe", url: "https://cafe.example" },
  { name: "Big Bet", category: "gambling" },
  { name: "Brew Co", category: "alcohol" },
  { name: "Printers", category: "not-a-category" },
];

describe("age-restricted sponsors", () => {
  it("are left out of the public list by default", () => {
    expect(normalizePublicPartners(rows).map((p) => p.name)).toEqual(["Local Cafe", "Printers"]);
  });
  it("are kept when the adult list is asked for, with their category", () => {
    const all = normalizePublicPartners(rows, "adult");
    expect(all.map((p) => p.name)).toEqual(["Local Cafe", "Big Bet", "Brew Co", "Printers"]);
    expect(all[1].category).toBe("gambling");
    expect(all[3].category).toBeUndefined();
  });
  it("reach adults but never children or people of unknown age, keeping each sponsor's place in the full list", () => {
    const all = normalizePublicPartners(rows, "adult");
    expect(forViewer(all, true).map((p) => p.slot)).toEqual([0, 1, 2, 3]);
    expect(forViewer(all, false).map((p) => [p.name, p.slot])).toEqual([["Local Cafe", 0], ["Printers", 3]]);
  });
  it("apply to club and association groups", () => {
    const assoc = new Map([["a1", { associationId: "a1", name: "Assoc", branding: { partners: [{ name: "Beer", category: "alcohol" }, { name: "Bank" }] } }]]);
    const club = { id: "c1", name: "Club", parentAssociationId: "a1", publicPartners: rows };
    const kid = sponsorGroups(club, assoc, 4, false);
    expect(kid.flatMap((g) => g.partners.map((p) => p.name))).toEqual(["Local Cafe", "Printers", "Bank"]);
    const adult = sponsorGroups(club, assoc, 4, true);
    expect(adult.flatMap((g) => g.partners.map((p) => p.name))).toContain("Beer");
    expect(adult[1].partners.find((p) => p.name === "Bank")?.slot).toBe(1);
  });
});
