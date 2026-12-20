import { describe, expect, it } from "vitest";
import { loadMatchStaff } from "@/lib/data/matchPlayers";

describe("match staff", () => {
  it("gives each coach and manager a link to their person page", async () => {
    const db = { collection: (n: string) => ({ find: () => { const c = { limit: () => c, toArray: async () => (n === "members" ? [{ memberId: "M1", personalInfo: { firstName: "Ged", lastName: "Aitchison" } }] : [{ teamId: "T1", staff: [{ memberId: "M1", role: "Coach" }] }]) }; return c; } }) } as never;
    expect(await loadMatchStaff(db, "fx1")).toEqual({ T1: [{ name: "Ged Aitchison", role: "Coach", memberId: "M1", href: "/competitions/people/M1" }] });
  });
});
