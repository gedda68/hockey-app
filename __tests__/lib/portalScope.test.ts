import { describe, expect, it } from "vitest";
import { getPublicClubs } from "@/lib/clubs/publicClubDirectory";
import { titleFromSlug } from "@/components/ui/ComingSoon";
import { inPortalFrame } from "@/components/website/associations/PortalFrameGate";

function fakeDb() {
  const seen: Record<string, unknown>[] = [];
  const db = { collection: () => ({ find: (q: Record<string, unknown>) => { seen.push(q); return { sort: () => ({ toArray: async () => [] }) }; } }) };
  return { db: db as never, seen };
}

describe("association scoping", () => {
  it("limits the clubs directory to the association's own clubs", async () => {
    const a = fakeDb();
    await getPublicClubs(a.db, { associationId: "bha" });
    expect(a.seen[0].$or).toEqual([{ associationId: "bha" }, { parentAssociationId: "bha" }]);
    const b = fakeDb();
    await getPublicClubs(b.db);
    expect(b.seen[0].$or).toBeUndefined();
  });
});

describe("coming soon page", () => {
  it("makes a readable title from the path", () => {
    expect(titleFromSlug(["representative", "selected-teams"])).toBe("Selected teams");
    expect(titleFromSlug(["officials"])).toBe("Officials");
  });
});

describe("portal frame pages", () => {
  it("frames the clubs directory but not a single club's pages or sign-in", () => {
    expect(inPortalFrame("/clubs")).toBe(true);
    expect(inPortalFrame("/competitions/matches")).toBe(true);
    expect(inPortalFrame("/clubs/chc/fixtures")).toBe(false);
    expect(inPortalFrame("/two-step")).toBe(false);
  });
});
