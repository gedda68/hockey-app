// What each role is offered in the sidebar: trimmed to its job, no page listed twice, and the competition coordinator
// gets the association's own groups.
import { describe, it, expect } from "vitest";
import { buildMenuForUser } from "@/lib/admin/buildMenu";
import type { User } from "@/lib/auth/AuthContext";
import type { MenuItem } from "@/app/(admin)/admin/global-config/menuConfig";

const user = (role: string, assoc = true): User => ({
  username: role, email: "x@x", firstName: "T", lastName: role, role,
  clubId: assoc ? undefined : "c1", clubSlug: assoc ? undefined : "chc", associationId: "bha",
  scopedRoles: [{ role, scopeType: assoc ? "association" : "club", scopeId: assoc ? "bha" : "c1", active: true }],
}) as unknown as User;

const paths = (items: MenuItem[]) => items.flatMap((i) => [i.href.split("?")[0], ...(i.subItems ?? []).map((s) => s.href.split("?")[0])]);
const has = (items: MenuItem[], re: RegExp) => paths(items).some((p) => re.test(p));

describe("role menus", () => {
  it("media and marketing is not offered the competition, selection or money pages", () => {
    const m = buildMenuForUser(user("media-marketing"));
    expect(has(m, /\/(draw-generator|fixtures-console|finals|season-rollover|publishing)$/)).toBe(false);
    expect(has(m, /\/(fees|financials|fines)$/)).toBe(false);
    expect(has(m, /\/(representative|selection-panel)$/)).toBe(false);
    expect(has(m, /^\/admin\/news$/)).toBe(true);
  });
  it("association coach, selector and registrar are not offered the money pages", () => {
    for (const r of ["assoc-coach", "assoc-selector"]) expect(has(buildMenuForUser(user(r)), /\/(financials|fines)$/)).toBe(false);
    expect(has(buildMenuForUser(user("assoc-registrar")), /\/(fees)$/)).toBe(true);
    expect(has(buildMenuForUser(user("assoc-registrar")), /\/(selection-panel|draw-generator)$/)).toBe(false);
  });
  it("the competition coordinator gets the association's competition groups, not the money", () => {
    const m = buildMenuForUser(user("assoc-competition"));
    expect(m.some((i) => i.label === "My Association")).toBe(true);
    expect(has(m, /\/draw-generator$/)).toBe(true);
    expect(has(m, /\/fixtures-console$/)).toBe(true);
    expect(has(m, /\/finals$/)).toBe(true);
    expect(has(m, /\/(financials|fines)$/)).toBe(false);
  });
  it("a club registrar does not see the discipline and breach registers", () => {
    const m = buildMenuForUser(user("registrar", false));
    expect(has(m, /^\/admin\/(disciplinary-register|privacy-incidents)$/)).toBe(false);
    expect(has(m, /^\/admin\/books$/)).toBe(true);
    expect(has(m, /^\/admin\/members$/)).toBe(true);
  });
  it("officials do not see Training", () => {
    expect(has(buildMenuForUser(user("umpire", false)), /^\/admin\/training$/)).toBe(false);
  });
  it("no page is listed twice", () => {
    for (const r of ["association-admin", "assoc-coach", "media-marketing", "club-admin"]) {
      const m = buildMenuForUser(user(r, r !== "club-admin" && r !== "coach"));
      const tops = m.map((i) => i.href);
      expect(new Set(tops).size).toBe(tops.length);
    }
  });
  it("the association administrator keeps everything", () => {
    const m = buildMenuForUser(user("association-admin"));
    expect(has(m, /\/(financials|fines)$/)).toBe(true);
    expect(has(m, /\/draw-generator$/)).toBe(true);
  });
});

describe("association menu has no loose items", () => {
  for (const role of ["association-admin", "assoc-committee", "assoc-registrar", "assoc-competition", "media-marketing"]) {
    it(`${role}: nothing is left under More`, () => {
      const u = { ...user(role), orgBelow: { clubs: 17, associations: 0 } } as User;
      const m = buildMenuForUser(u);
      expect(m.filter((i) => i.section === "other").map((i) => i.label)).toEqual([]);
    });
  }
  it("the association administrator finds the moved pages in their groups", () => {
    const m = buildMenuForUser({ ...user("association-admin"), orgBelow: { clubs: 17, associations: 0 } } as User);
    const sec = (re: RegExp) => m.find((i) => re.test(i.href.split("?")[0]))?.section;
    expect(sec(/^\/admin\/training$/)).toBe("a_competition");
    expect(sec(/^\/admin\/season-locks$/)).toBe("a_competition");
    expect(sec(/^\/admin\/reports$/)).toBe("a_insights");
    expect(sec(/^\/admin\/retention$/)).toBe("governance");
    expect(sec(/^\/admin\/sponsor-bookings$/)).toBe("content");
    expect(sec(/^\/admin\/problem-reports$/)).toBe("platform");
  });
});

import { evaluateAdminRouteAccess } from "@/lib/auth/adminRouteAccess";

describe("home page gallery and league setup", () => {
  const sess = (role: string) => ({ role, scopedRoles: [{ role, scopeType: "global" as const }] }) as never;
  it("club administrators and committees are not offered the gallery and cannot open it", () => {
    for (const r of ["club-admin", "club-committee"]) {
      expect(has(buildMenuForUser(user(r, false)), /home-gallery$/)).toBe(false);
      expect(evaluateAdminRouteAccess("/admin/settings/home-gallery", sess(r))).not.toBe("allow");
    }
  });
  it("the association and its media officers keep the gallery", () => {
    for (const r of ["association-admin", "media-marketing"]) {
      expect(has(buildMenuForUser(user(r)), /home-gallery$/)).toBe(true);
      expect(evaluateAdminRouteAccess("/admin/settings/home-gallery", sess(r))).toBe("allow");
    }
  });
  it("a club administrator has no league setup or live scorer, and media and marketing has no league setup", () => {
    const m = buildMenuForUser(user("club-admin", false));
    expect(m.some((i) => i.label === "League setup" || i.label === "Live scorer")).toBe(false);
    expect(buildMenuForUser(user("media-marketing")).some((i) => i.label === "League setup")).toBe(false);
  });
});

describe("the club directory", () => {
  const sess = (role: string) => ({ role, scopedRoles: [{ role, scopeType: "global" as const }] }) as never;
  it("a club's own people are not offered the club directory and cannot open it", () => {
    for (const r of ["club-admin", "club-committee", "registrar", "coach", "manager"]) {
      const m = buildMenuForUser(user(r, false));
      expect(m.some((i) => i.label === "Clubs"), r).toBe(false);
      expect(has(m, /^\/admin\/clubs$/), r).toBe(false);
      expect(evaluateAdminRouteAccess("/admin/clubs", sess(r)), r).not.toBe("allow");
      expect(evaluateAdminRouteAccess("/admin/clubs/selection-policy", sess(r)), r).not.toBe("allow");
    }
  });
  it("they keep their own club's selection policy", () => {
    const m = buildMenuForUser(user("club-admin", false));
    expect(m.some((i) => i.label === "Team selection policy" && /\/admin\/clubs\/[^/]+\/selection-policy$/.test(i.href))).toBe(true);
  });
  it("the association and above keep the directory", () => {
    for (const r of ["association-admin", "assoc-committee", "super-admin"]) {
      expect(evaluateAdminRouteAccess("/admin/clubs", sess(r)), r).toBe("allow");
    }
  });
});

describe("club menu groups and media-marketing", () => {
  const sectionOf = (m: { label: string; section?: string }[], l: string) => m.find((i) => i.label === l)?.section;
  it("the People & clubs group holds only people pages for a club", () => {
    const m = buildMenuForUser(user("club-admin", false));
    const dir = m.filter((i) => i.section === "directory").map((i) => i.label).sort();
    expect(dir).toEqual(["Club Registrations", "Members", "Volunteer shifts"].sort());
    expect(sectionOf(m, "Sponsor bookings")).toBe("content");
    expect(sectionOf(m, "Year-end lock")).toBe("competition");
  });
  it("media-marketing can use announcements, social pages and sponsor bookings", () => {
    const m = buildMenuForUser(user("media-marketing", false));
    for (const l of ["Announcements", "Social pages", "Sponsor bookings"]) expect(m.some((i) => i.label === l), l).toBe(true);
    const s = { role: "media-marketing", scopedRoles: [{ role: "media-marketing", scopeType: "association" as const, scopeId: "bha" }], associationId: "bha" } as never;
    expect(evaluateAdminRouteAccess("/admin/social", s)).toBe("allow");
    expect(evaluateAdminRouteAccess("/admin/announcements", s)).toBe("allow");
  });
});

describe("club committee limits", () => {
  const sess = { role: "club-committee", clubId: "x", scopedRoles: [{ role: "club-committee", scopeType: "club" as const, scopeId: "x" }] } as never;
  it("has no Bulk Import or Lists, and cannot open them", () => {
    const m = buildMenuForUser(user("club-committee", false));
    expect(m.some((i) => i.label === "Bulk Import" || i.label === "Lists")).toBe(false);
    expect(evaluateAdminRouteAccess("/admin/bulk-import", sess)).not.toBe("allow");
    expect(evaluateAdminRouteAccess("/admin/configuration/lists", sess)).not.toBe("allow");
    expect(evaluateAdminRouteAccess("/admin/bulk-import", { role: "club-admin", clubId: "x", scopedRoles: [{ role: "club-admin", scopeType: "club", scopeId: "x" }] } as never)).toBe("allow");
  });
  it("can look at the club's fees but not change them", async () => {
    const { decideArea } = await import("@/lib/access/areaAccess");
    expect(decideArea(null, "club-committee", "fees", "R").allowed).toBe(true);
    expect(decideArea(null, "club-committee", "fees", "E").allowed).toBe(false);
    expect(decideArea(null, "club-admin", "fees", "E").allowed).toBe(true);
    expect(decideArea(null, "club-committee", "members", "E").allowed).toBe(true);
  });
});

describe("club registrar limits", () => {
  it("has no selection policy, training or club config, but keeps registrations and the books", () => {
    const m = buildMenuForUser(user("registrar", false));
    for (const l of ["Team selection policy", "Training", "Club Config"]) expect(m.some((i) => i.label === l), l).toBe(false);
    for (const l of ["Members", "Club Registrations", "Books, budget and GST", "Fee Config", "Lists"]) expect(m.some((i) => i.label === l), l).toBe(true);
  });
});

describe("club team selector menu", () => {
  it("keeps selection pages and injuries, drops My Club edit, Bulk Import and Incidents", () => {
    const m = buildMenuForUser(user("team-selector", false));
    for (const l of ["Squads", "Match rosters", "Team selection policy", "Injuries"]) expect(m.some((i) => i.label === l), l).toBe(true);
    for (const l of ["My Club", "Bulk Import", "Incidents"]) expect(m.some((i) => i.label === l), l).toBe(false);
  });
});

describe("My Club only where the page opens", () => {
  it("is hidden for roles that cannot open the club edit page, kept for those that can", () => {
    for (const r of ["coach", "manager", "team-selector", "volunteer", "umpire", "technical-official"]) {
      expect(buildMenuForUser(user(r, false)).some((i) => i.label === "My Club"), r).toBe(false);
    }
    for (const r of ["club-admin", "club-committee", "registrar"]) {
      expect(buildMenuForUser(user(r, false)).some((i) => i.label === "My Club"), r).toBe(true);
    }
  });
});

describe("selector availability", () => {
  it("team selectors are offered Squad availability", () => {
    expect(buildMenuForUser(user("team-selector", false)).some((i) => i.label === "Squad availability")).toBe(true);
  });
});

describe("umpire menu", () => {
  it("has match reports and no playing-only pages", () => {
    const m = buildMenuForUser(user("umpire", false));
    expect(m.some((i) => i.label === "Match reports" && i.href === "/my-umpiring")).toBe(true);
    for (const l of ["Player Draft", "Player pool", "Selection Appeals"]) expect(m.some((i) => i.label === l), l).toBe(false);
    expect(buildMenuForUser(user("coach", false)).some((i) => i.label === "Match reports")).toBe(false);
  });
  it("can open the match reports page", () => {
    const s = { role: "umpire", scopedRoles: [{ role: "umpire", scopeType: "club" as const, scopeId: "x" }], clubId: "x" } as never;
    expect(evaluateAdminRouteAccess("/my-umpiring", s)).toBe("allow");
  });
});

describe("parent menu", () => {
  it("keeps family pages, child-related pages and injuries; drops training, officiating and committee pages", () => {
    const m = buildMenuForUser(user("parent", false));
    for (const l of ["My Children", "Family Account", "My Availability", "Selection Appeals", "Transfers", "Injuries", "Incidents"]) expect(m.some((i) => i.label === l), l).toBe(true);
    for (const l of ["Training", "Player Draft", "Nominations"]) expect(m.some((i) => i.label === l), l).toBe(false);
  });
});

describe("club admin menu names", () => {
  it("tells the awards setup page from the member awards page, and the shop from events", () => {
    const l = buildMenuForUser(user("club-admin", false)).map((i) => i.label);
    expect(l).toContain("Manage season awards");
    expect(l).toContain("Season Awards");
    expect(l).toContain("Shop and tickets");
    expect(l).toContain("Events");
  });
});

describe("team entries menu", () => {
  it("club admin and committee can enter teams; coaches cannot", () => {
    for (const r of ["club-admin", "club-committee"]) {
      expect(buildMenuForUser(user(r, false)).some((i) => i.href === "/admin/team-entries"), r).toBe(true);
      expect(evaluateAdminRouteAccess("/admin/team-entries", { role: r, clubId: "x", scopedRoles: [{ role: r, scopeType: "club", scopeId: "x" }] } as never), r).toBe("allow");
    }
    expect(buildMenuForUser(user("coach", false)).some((i) => i.href === "/admin/team-entries")).toBe(false);
    expect(evaluateAdminRouteAccess("/admin/team-entries", { role: "coach", clubId: "x", scopedRoles: [{ role: "coach", scopeType: "club", scopeId: "x" }] } as never)).not.toBe("allow");
  });
  it("the association's menu has Team entries", () => {
    const m = buildMenuForUser({ role: "association-admin", associationId: "bha", scopedRoles: [{ role: "association-admin", scopeType: "association", scopeId: "bha" }] } as never);
    expect(m.some((i) => i.href === "/admin/associations/bha/entries")).toBe(true);
  });
});

describe("manager menu", () => {
  it("keeps the team's day-to-day pages and drops selection and player pages", () => {
    const m = buildMenuForUser(user("manager", false));
    for (const re of [/^\/admin\/teams$/, /^\/admin\/training$/, /^\/admin\/squads$/, /^\/admin\/injuries$/, /^\/admin\/incidents$/, /^\/admin\/team-availability$/, /^\/admin\/club-fixtures$/]) expect(has(m, re), String(re)).toBe(true);
    for (const re of [/selection-policy$/, /^\/admin\/my-draft$/, /^\/admin\/player-pool$/, /^\/admin\/selection-appeals$/]) expect(has(m, re), String(re)).toBe(false);
  });
});

describe("association committee and registrar menus", () => {
  it("committee oversees but does not run the competition, pay officials or coach", () => {
    const m = buildMenuForUser(user("assoc-committee"));
    for (const re of [/\/competition-panel$/, /\/division-teams$/, /\/entries$/, /\/fees$/, /^\/admin\/members$/, /^\/admin\/reports$/, /^\/admin\/meetings$/, /\/selection-policy$/]) expect(has(m, re), String(re)).toBe(true);
    for (const re of [/\/draw-generator$/, /\/fixtures-console$/, /\/publishing$/, /\/season-rollover$/, /\/umpire-payments$/, /^\/admin\/draft$/, /^\/admin\/training$/, /^\/admin\/squads$/, /^\/admin\/scorer$/, /\/events$/, /\/website$/]) expect(has(m, re), String(re)).toBe(false);
  });
  it("registrar keeps people, fees, entries and the official registers", () => {
    const m = buildMenuForUser(user("assoc-registrar"));
    for (const re of [/\/entries$/, /\/fees$/, /^\/admin\/members$/, /^\/admin\/umpires$/, /\/official-register$/, /^\/admin\/team-tournaments$/]) expect(has(m, re), String(re)).toBe(true);
    for (const re of [/^\/admin\/training$/, /^\/admin\/draft$/, /^\/admin\/competition-awards$/, /^\/admin\/ballots$/, /^\/admin\/shop$/, /\/events$/, /\/website$/]) expect(has(m, re), String(re)).toBe(false);
  });
});

describe("association coordinator, selector and coach menus", () => {
  it("coordinator has no people lists; selector and coach have no events or website pages", () => {
    const c = buildMenuForUser(user("assoc-competition"));
    for (const re of [/\/draw-generator$/, /\/fixtures-console$/, /\/publishing$/]) expect(has(c, re), String(re)).toBe(true);
    for (const re of [/^\/admin\/members$/, /^\/admin\/players$/, /^\/admin\/coaches$/]) expect(has(c, re), String(re)).toBe(false);
    for (const r of ["assoc-selector", "assoc-coach"]) {
      const m = buildMenuForUser(user(r));
      expect(has(m, /\/draw-generator$/), r).toBe(true);
      for (const re of [/\/events$/, /\/website$/]) expect(has(m, re), `${r} ${re}`).toBe(false);
    }
  });
});

describe("club branding page", () => {
  const as = (role: string) => ({ role, clubId: "x", scopedRoles: [{ role, scopeType: "club", scopeId: "x" }] }) as never;
  it("opens for club admin and committee, not for other club roles", () => {
    for (const r of ["club-admin", "club-committee"]) expect(evaluateAdminRouteAccess("/admin/clubs/x/branding", as(r)), r).toBe("allow");
    for (const r of ["coach", "manager", "registrar", "team-selector", "volunteer"]) expect(evaluateAdminRouteAccess("/admin/clubs/x/branding", as(r)), r).not.toBe("allow");
  });
});

describe("system health page", () => {
  it("is for the super administrator only", () => {
    const as = (role: string) => ({ role, associationId: "bha", clubId: "x", scopedRoles: [{ role, scopeType: "association", scopeId: "bha" }] }) as never;
    expect(evaluateAdminRouteAccess("/admin/system-health", as("super-admin"))).toBe("allow");
    for (const r of ["association-admin", "club-admin"]) expect(evaluateAdminRouteAccess("/admin/system-health", as(r)), r).not.toBe("allow");
    expect(buildMenuForUser(user("club-admin", false)).some((i) => i.href === "/admin/system-health")).toBe(false);
  });
});

describe("fantasy league admin page", () => {
  it("is in the association menu and opens for association staff who run the competition", () => {
    const as = (role: string) => ({ role, associationId: "bha", scopedRoles: [{ role, scopeType: "association", scopeId: "bha" }] }) as never;
    expect(buildMenuForUser(as("association-admin")).some((i) => i.href === "/admin/associations/bha/fantasy")).toBe(true);
    expect(evaluateAdminRouteAccess("/admin/associations/bha/fantasy", as("association-admin"))).toBe("allow");
  });
});
