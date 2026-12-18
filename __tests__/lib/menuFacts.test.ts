import { describe, expect, it } from "vitest";
import { hiddenFactHrefs } from "@/lib/member/menuFactsRules";
import { buildMenuForUser } from "@/lib/admin/buildMenu";

const none = { appointments: false, meetings: false, injuries: false, incidents: false };
const user = (role: string, menuFacts?: typeof none) => ({ role, clubId: "x", scopedRoles: [{ role, scopeType: "club", scopeId: "x" }], menuFacts }) as never;
const labels = (m: { label: string }[]) => m.map((i) => i.label);

describe("menu facts", () => {
  it("hides the four pages from a plain member with nothing in them", () => {
    expect(hiddenFactHrefs(none, "member").sort()).toEqual(["/admin/incidents", "/admin/injuries", "/admin/my-appointments", "/admin/my-meetings"]);
    const l = labels(buildMenuForUser(user("member", none)));
    for (const x of ["My Appointments", "My Meetings", "Injuries", "Incidents"]) expect(l, x).not.toContain(x);
  });
  it("shows each page once there is something in it", () => {
    const l = labels(buildMenuForUser(user("parent", { ...none, meetings: true, injuries: true })));
    expect(l).toContain("My Meetings");
    expect(l).toContain("Injuries");
    expect(l).not.toContain("Incidents");
  });
  it("never trims staff, and leaves everything when the facts are unknown", () => {
    expect(hiddenFactHrefs(none, "club-admin")).toEqual([]);
    expect(hiddenFactHrefs(undefined, "member")).toEqual([]);
    expect(labels(buildMenuForUser(user("coach", none)))).toContain("Injuries");
  });
});
