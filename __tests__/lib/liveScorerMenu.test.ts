// @vitest-environment node
import { describe, expect, it } from "vitest";
import { filterMenuForRole } from "@/app/(admin)/admin/global-config/menuConfig";
import { regroupForAssociation } from "@/lib/admin/associationMenu";

describe("Live scorer menu entry", () => {
  it("is offered to the roles that can score", () => {
    for (const r of ["super-admin", "association-admin", "assoc-competition", "umpire", "volunteer"]) {
      expect(filterMenuForRole(r).some((i) => i.href === "/admin/scorer")).toBe(true);
    }
  });
  it("is not offered to players or clubs", () => {
    for (const r of ["player", "parent", "club-admin"]) {
      expect(filterMenuForRole(r).some((i) => i.href === "/admin/scorer")).toBe(false);
    }
  });
  it("sits in the association's Competition management group, not under More", () => {
    const items = filterMenuForRole("association-admin");
    const out = regroupForAssociation({ items, associationId: "A1", opens: () => true });
    const scorer = out.find((i) => i.href === "/admin/scorer");
    expect(scorer?.section).toBe("a_competition");
  });
});
