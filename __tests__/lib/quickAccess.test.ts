import { describe, it, expect } from "vitest";
import { buildMenuForUser } from "@/lib/admin/buildMenu";
import { quickAccessGroups } from "@/lib/admin/quickAccess";
import type { User } from "@/lib/auth/AuthContext";

const u = (role: string, assoc: boolean) => ({
  username: role, email: "x@x", firstName: "T", lastName: role, role,
  clubId: assoc ? undefined : "c1", clubSlug: assoc ? undefined : "chc", associationId: "bha",
  scopedRoles: [{ role, scopeType: assoc ? "association" : "club", scopeId: assoc ? "bha" : "c1", active: true }],
}) as unknown as User;

describe("quick access", () => {
  it("an association administrator gets the association's groups, with their own pages tucked away", () => {
    const { groups, own } = quickAccessGroups(buildMenuForUser(u("association-admin", true)), false);
    const labels = groups.map((g) => g.label);
    expect(labels).toContain("Competition management");
    expect(labels).toContain("Finance");
    expect(labels).not.toContain("My account");
    expect(own.map((g) => g.key).sort()).toEqual(["participation", "personal"]);
    expect(groups.flatMap((g) => g.items).some((i) => i.href === "/admin/dashboard")).toBe(false);
  });
  it("a plain member sees their own pages as they are", () => {
    const { groups, own } = quickAccessGroups(buildMenuForUser(u("member", false)), true);
    expect(own).toEqual([]);
    expect(groups.map((g) => g.key)).toContain("personal");
  });
});
