import { describe, expect, it } from "vitest";
import { buildMenuForUser, groupMenuBySection } from "@/lib/admin/buildMenu";
import { canOpenAdminPath } from "@/lib/auth/adminRouteAccess";
import { menuConfig } from "@/app/(admin)/admin/global-config/menuConfig";

const user = (over: Record<string, unknown> = {}) => ({
  userId: "u", username: "u", email: "u@x.com", firstName: "U", lastName: "Ser", role: "member",
  scopedRoles: [], clubId: "c1", clubSlug: "chc", associationId: null, ...over,
}) as any;
const hrefs = (u: any) => buildMenuForUser(u).map((i) => i.href);

describe("buildMenuForUser (shared by the sidebar and dashboard tiles)", () => {
  it("hides the family pages from someone with no children, and shows them to a parent", () => {
    expect(hrefs(user({ family: { hasChildren: false } }))).not.toContain("/admin/my-children");
    expect(hrefs(user({ family: { hasChildren: false } }))).not.toContain("/admin/guardian-approvals");
    expect(hrefs(user({ family: { hasChildren: true } }))).toContain("/admin/my-children");
  });

  it("leaves the family pages visible when it isn't known yet", () => {
    expect(hrefs(user())).toContain("/admin/my-children");
  });

  it("shows My Duties and My Pay only to officials and people who are paid", () => {
    const plain = hrefs(user({ officiating: { isOfficial: false, paid: false } }));
    expect(plain).not.toContain("/admin/my-duties");
    expect(plain).not.toContain("/admin/my-pay");
    const coachPaid = hrefs(user({ officiating: { isOfficial: false, paid: true } }));
    expect(coachPaid).toContain("/admin/my-pay");
    expect(coachPaid).not.toContain("/admin/my-duties");
    const official = hrefs(user({ officiating: { isOfficial: true, paid: true } }));
    expect(official).toContain("/admin/my-duties");
    expect(official).toContain("/admin/my-pay");
  });

  it("leaves My Duties and My Pay visible when it isn't known yet", () => {
    expect(hrefs(user())).toContain("/admin/my-duties");
    expect(hrefs(user())).toContain("/admin/my-pay");
  });

  it("does not offer a plain member the administrator pages", () => {
    const h = hrefs(user({ family: { hasChildren: false } }));
    expect(h).not.toContain("/admin/club-health");
    expect(h).not.toContain("/admin/announcements");
    expect(h).toContain("/admin/nominate");
  });
});

const ROLES = ["association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition", "media-marketing",
  "club-admin", "club-committee", "coach", "manager", "registrar", "umpire", "technical-official", "volunteer", "team-selector", "member", "player", "parent"];
const orgUser = (role: string) => {
  const assoc = role.startsWith("assoc") || role === "association-admin" || role === "media-marketing";
  return user({ role, clubId: assoc ? null : "c1", clubSlug: assoc ? null : "chc", associationId: assoc ? "a1" : null });
};

describe("menu audit", () => {
  it.each(ROLES)("%s is never offered a page the route rules refuse", (role) => {
    const items = buildMenuForUser(orgUser(role)).flatMap((i) => [i, ...(i.subItems ?? [])]);
    const dead = items
      .filter((i) => i.href && i.href !== "#" && !/^\/admin\/(clubs|associations)\/[^/]+\//.test(i.href))
      .filter((i) => !canOpenAdminPath(i.href.split("?")[0], [role]))
      .map((i) => `${i.label} ${i.href}`);
    expect(dead).toEqual([]);
  });

  it("gives an ordinary member only their own pages, with welfare and participation grouped apart", () => {
    const groups = Object.fromEntries(groupMenuBySection(buildMenuForUser(orgUser("member"))).map((g) => [g.key, g.items.map((i) => i.label)]));
    expect(Object.keys(groups).sort()).toEqual(["overview", "competition", "participation", "personal", "welfare"].sort());
    expect(groups.welfare).toEqual(expect.arrayContaining(["Injuries", "Incidents", "Concerns and Cases"]));
    expect(groups.personal).toEqual(expect.arrayContaining(["My Details", "My Fees & Payments", "My Privacy"]));
    expect(groups.participation).toEqual(expect.arrayContaining(["Nominations", "My Duties", "Player Draft"]));
    expect(groups.personal.length).toBeLessThan(10);
  });

  it("shows money pages to treasurers and not to coaches or umpires", () => {
    for (const role of ["club-admin", "club-committee", "registrar"]) expect(hrefs(orgUser(role))).toEqual(expect.arrayContaining(["/admin/books", "/admin/shop"]));
    for (const role of ["coach", "manager", "umpire", "member"]) {
      const h = hrefs(orgUser(role));
      expect(h).not.toContain("/admin/books");
      expect(h).not.toContain("/admin/shop");
      expect(h).not.toContain("/admin/finance-summary");
    }
  });

  it("keeps platform tools to the super administrator", () => {
    const sup = hrefs(user({ role: "super-admin", clubId: null, associationId: null }));
    expect(sup).toContain("/admin/training-outbox");
    for (const role of ["association-admin", "club-admin"]) expect(hrefs(orgUser(role))).not.toContain("/admin/training-outbox");
    expect(canOpenAdminPath("/admin/training-outbox", ["club-admin"])).toBe(false);
    expect(canOpenAdminPath("/admin/training-outbox", ["super-admin"])).toBe(true);
  });

  it("gives every top-level entry a section so nothing lands in 'More'", () => {
    expect(menuConfig.filter((i) => !i.section).map((i) => i.label)).toEqual([]);
  });
});
