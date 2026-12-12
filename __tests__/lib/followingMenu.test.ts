// @vitest-environment node
import { describe, expect, it } from "vitest";
import { filterMenuForRole } from "@/app/(admin)/admin/global-config/menuConfig";
import { regroupForAssociation } from "@/lib/admin/associationMenu";

describe("Following menu item", () => {
  it("is offered to every kind of signed-in person, with the live count on", () => {
    for (const r of ["player", "parent", "member", "club-admin", "association-admin", "super-admin"]) {
      const item = filterMenuForRole(r).find((i) => i.href === "/admin/following");
      expect(item, r).toMatchObject({ label: "Following", section: "personal", liveBadge: "following" });
    }
  });

  it("stays in the association menu, count included", () => {
    const out = regroupForAssociation({ items: filterMenuForRole("association-admin"), associationId: "A1", opens: () => true });
    expect(out.find((i) => i.href === "/admin/following")).toMatchObject({ liveBadge: "following" });
  });
});
