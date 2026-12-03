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

describe("role scope and written details", () => {
  it("changes a role's scope for one club and records only the difference", async () => {
    const { changeOrgMatrix: ch, applyOrgMatrix: ap } = await import("@/lib/access/orgMatrix");
    let d = ch("club", "club-a", { orgType: "club", orgId: "club-a", edits: {}, custom: [] }, { action: "setScope", roleKey: "club:selector", scope: "team" });
    if (!d.ok) throw new Error(d.error);
    expect(d.doc.edits["club:selector"].scope).toBe("team");
    expect(ap("club", d.doc).find((r) => r.key === "club:selector")?.scope).toBe("team");
    d = ch("club", "club-a", d.doc, { action: "setScope", roleKey: "club:selector", scope: "club" });
    if (!d.ok) throw new Error(d.error);
    expect(d.doc.edits["club:selector"]).toBeUndefined();
  });

  it("carries the spreadsheet wording and lets a club reword it", async () => {
    const { changeOrgMatrix: ch, applyOrgMatrix: ap } = await import("@/lib/access/orgMatrix");
    const base = ap("club", null).find((r) => r.key === "club:head-coach");
    expect(base?.details?.neverView).toMatch(/Other teams/);
    const d = ch("club", "club-a", { orgType: "club", orgId: "club-a", edits: {}, custom: [] }, { action: "setDetails", roleKey: "club:head-coach", details: { description: "Our own words" } });
    if (!d.ok) throw new Error(d.error);
    expect(ap("club", d.doc).find((r) => r.key === "club:head-coach")?.details?.description).toBe("Our own words");
  });
});

describe("menu highlighting", () => {
  it("matches the list in the query so only the chosen list is highlighted", async () => {
    const { hrefActive } = await import("@/lib/admin/buildMenu");
    expect(hrefActive("/admin/categories?list=gender", "/admin/categories", "list=gender")).toBe(true);
    expect(hrefActive("/admin/categories?list=state", "/admin/categories", "list=gender")).toBe(false);
    expect(hrefActive("/admin/configuration/roles", "/admin/configuration/roles/club%3Ahead-coach", "")).toBe(true);
  });
});
