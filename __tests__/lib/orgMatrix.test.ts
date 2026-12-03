import { describe, it, expect } from "vitest";
import { applyOrgMatrix, changeOrgMatrix, type OrgMatrixDoc } from "@/lib/access/orgMatrix";
import { resolveAccess, setOrgRoles, getMatrixRole, getOrgRole, rolesForOrg } from "@/lib/access/matrix";
import { canAppoint } from "@/lib/access/appointments";

const empty = (): OrgMatrixDoc => ({ orgType: "club", orgId: "club-a", edits: {}, custom: [] });
const ok = (r: ReturnType<typeof changeOrgMatrix>) => { if (!r.ok) throw new Error(r.error); return r.doc; };

describe("per-club roles matrix", () => {
  it("keeps only the differences from the standard list", () => {
    let d = ok(changeOrgMatrix("club", "club-a", empty(), { action: "setAccess", roleKey: "club:head-coach", access: { financeFees: "R" } }));
    expect(d.edits["club:head-coach"].access).toEqual({ financeFees: "R" });
    d = ok(changeOrgMatrix("club", "club-a", d, { action: "setAccess", roleKey: "club:head-coach", access: { financeFees: "-" } }));
    expect(d.edits["club:head-coach"]).toBeUndefined();
  });

  it("applies the club's changes only to that club", () => {
    const d = ok(changeOrgMatrix("club", "club-a", empty(), { action: "setAccess", roleKey: "club:head-coach", access: { financeFees: "R" } }));
    setOrgRoles("club", "club-a", applyOrgMatrix("club", d));
    const h = [{ roleKey: "club:head-coach", orgType: "club" as const, orgId: "club-a", teamIds: ["t1"], status: "active" as const }];
    expect(resolveAccess(h, { kind: "org", orgType: "club", orgId: "club-a" }, { blueCardValid: true }).areas.financeFees).toBe("R");
    const other = [{ ...h[0], orgId: "club-b" }];
    expect(resolveAccess(other, { kind: "org", orgType: "club", orgId: "club-b" }, { blueCardValid: true }).areas.financeFees).toBe("-");
  });

  it("adds a club's own role, copying another", () => {
    const d = ok(changeOrgMatrix("club", "club-a", empty(), { action: "add", name: "Social Media Volunteer", copyFrom: "club:head-coach" }));
    expect(d.custom).toHaveLength(1);
    setOrgRoles("club", "club-a", applyOrgMatrix("club", d));
    const key = d.custom[0].key;
    expect(getMatrixRole(key)?.custom).toBe(true);
    expect(getOrgRole("club", "club-a", key)?.scope).toBe("team");
    expect(changeOrgMatrix("club", "club-a", d, { action: "add", name: "social media volunteer" }).ok).toBe(false);
  });

  it("a retired role can't be handed out again", () => {
    const d = ok(changeOrgMatrix("club", "club-a", empty(), { action: "retire", roleKey: "club:selector" }));
    setOrgRoles("club", "club-a", applyOrgMatrix("club", d));
    const role = getOrgRole("club", "club-a", "club:selector")!;
    const access = resolveAccess([], { kind: "org", orgType: "club", orgId: "club-a" });
    expect(canAppoint({ access, isSuperAdmin: true }, role).ok).toBe(false);
    expect(canAppoint({ access, isSuperAdmin: true }, rolesForOrg("club").find((r) => r.key === "club:selector")!).ok).toBe(true);
  });

  it("rejects unknown roles and removing standard roles", () => {
    expect(changeOrgMatrix("club", "club-a", empty(), { action: "retire", roleKey: "club:nope" }).ok).toBe(false);
    expect(changeOrgMatrix("club", "club-a", empty(), { action: "remove", roleKey: "club:head-coach" }).ok).toBe(false);
  });
});
