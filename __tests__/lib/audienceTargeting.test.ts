import { describe, expect, it } from "vitest";
import { cleanTargeting, hasAnyRole, isTargeted, reaches } from "@/lib/announcements/targeting";
import { estimateReach, type ReachMember } from "@/lib/announcements/reach";
import { STARTERS, TemplateInput } from "@/lib/announcements/templates";

const now = new Date("2027-03-01T00:00:00Z");
const m = (id: string, extra: Partial<ReachMember> = {}): ReachMember => ({ memberId: id, name: `N ${id}`, dateOfBirth: "1990-01-01", ...extra });

describe("role and unfinancial targeting", () => {
  it("cleans roles and counts them as targeting", () => {
    const t = cleanTargeting({ roles: ["Role-Coach", "coach", " umpire "], unfinancialOnly: true });
    expect(t.roles).toEqual(["coach", "umpire"]);
    expect(isTargeted(t)).toBe(true);
    expect(isTargeted(cleanTargeting({}))).toBe(false);
    expect(isTargeted({ unfinancialOnly: true })).toBe(true);
  });
  it("matches roles loosely, and 'player' covers every kind of player", () => {
    expect(hasAnyRole(["role-coach"], ["coach"])).toBe(true);
    expect(hasAnyRole(["junior-player"], ["player"])).toBe(true);
    expect(hasAnyRole(["coach"], ["umpire"])).toBe(false);
    expect(hasAnyRole(undefined, ["coach"])).toBe(false);
  });
  it("reaches a person by role, and only the unfinancial when asked", () => {
    const t = { roles: ["coach"], unfinancialOnly: false };
    expect(reaches(t, { teamIds: [], roles: ["coach"] }, [], now)).toBe(true);
    expect(reaches(t, { teamIds: [], roles: ["player"] }, [], now)).toBe(false);
    const owing = { unfinancialOnly: true };
    expect(reaches(owing, { teamIds: [], unfinancial: true }, [], now)).toBe(true);
    expect(reaches(owing, { teamIds: [], unfinancial: false }, [], now)).toBe(false);
  });
  it("reaches the parent of an unfinancial child", () => {
    expect(reaches({ unfinancialOnly: true }, { teamIds: [] }, [{ teamIds: [], unfinancial: true }], now)).toBe(true);
    expect(reaches({ unfinancialOnly: true, includeGuardians: false }, { teamIds: [] }, [{ teamIds: [], unfinancial: true }], now)).toBe(false);
  });
  it("lists who would get it, with guardians marked", () => {
    const kid = m("k", { dateOfBirth: "2015-01-01", unfinancial: true, guardianIds: ["p"] });
    const r = estimateReach({ level: "club", targeting: cleanTargeting({ unfinancialOnly: true }), scope: [kid, m("a", { unfinancial: false }), m("p")], now });
    expect(r.total).toBe(2);
    expect(r.people).toEqual([{ memberId: "k", name: "N k", via: "direct" }, { memberId: "p", name: "N p", via: "guardian", childName: "N k" }]);
  });
  it("filters the preview by role", () => {
    const r = estimateReach({ level: "club", targeting: cleanTargeting({ roles: ["umpire"] }), scope: [m("u", { roles: ["umpire"] }), m("c", { roles: ["coach"] })], now });
    expect(r.people.map((p) => p.memberId)).toEqual(["u"]);
  });
  it("an untargeted announcement still reaches everyone", () => {
    expect(estimateReach({ level: "club", scope: [m("a"), m("b")], now }).total).toBe(2);
  });
});

describe("message templates", () => {
  it("ships starters that are valid templates", () => {
    for (const s of STARTERS) expect(TemplateInput.safeParse({ name: s.name, title: s.title, body: s.body, roles: s.roles, unfinancialOnly: s.unfinancialOnly }).success).toBe(true);
    expect(STARTERS.find((s) => s.unfinancialOnly)).toBeTruthy();
  });
  it("needs a name, headline and message", () => {
    expect(TemplateInput.safeParse({ name: "x", title: "t", body: "b" }).success).toBe(false);
    expect(TemplateInput.safeParse({ name: "Weekly", title: "", body: "b" }).success).toBe(false);
    expect(TemplateInput.parse({ name: "Weekly", title: "t", body: "b" }).roles).toEqual([]);
  });
});
