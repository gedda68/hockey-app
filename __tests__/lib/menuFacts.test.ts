import { describe, expect, it } from "vitest";
import { hiddenFactHrefs } from "@/lib/member/menuFactsRules";
import { buildMenuForUser } from "@/lib/admin/buildMenu";

const none = { appointments: false, meetings: false, injuries: false };
const user = (role: string, menuFacts?: typeof none) => ({ role, clubId: "x", scopedRoles: [{ role, scopeType: "club", scopeId: "x" }], menuFacts }) as never;
const labels = (m: { label: string }[]) => m.map((i) => i.label);

describe("menu facts", () => {
  it("hides the three pages from a plain member with nothing in them", () => {
    expect(hiddenFactHrefs(none, "member").sort()).toEqual(["/admin/injuries", "/admin/my-appointments", "/admin/my-meetings"]);
    const l = labels(buildMenuForUser(user("member", none)));
    for (const x of ["My Appointments", "My Meetings", "Injuries"]) expect(l, x).not.toContain(x);
    expect(l).toContain("Incidents"); // the one place a member can report something
  });
  it("shows each page once there is something in it", () => {
    const l = labels(buildMenuForUser(user("parent", { ...none, meetings: true, injuries: true })));
    expect(l).toContain("My Meetings");
    expect(l).toContain("Injuries");
  });
  it("never trims staff, and leaves everything when the facts are unknown", () => {
    expect(hiddenFactHrefs(none, "club-admin")).toEqual([]);
    expect(hiddenFactHrefs(undefined, "member")).toEqual([]);
    expect(labels(buildMenuForUser(user("coach", none)))).toContain("Injuries");
  });
});

describe("volunteer menu", () => {
  it("hides injuries and player-only pages, keeps the live scorer and incidents", () => {
    const l = labels(buildMenuForUser(user("volunteer", none)));
    for (const x of ["Injuries", "Player Draft", "Player pool", "Selection Appeals"]) expect(l, x).not.toContain(x);
    for (const x of ["Live scorer", "Incidents", "My Shifts"]) expect(l, x).toContain(x);
    expect(labels(buildMenuForUser(user("volunteer", { ...none, injuries: true })))).toContain("Injuries");
  });
});

describe("technical official menu", () => {
  it("keeps the scorer, match reports and incidents; hides injuries and player-only pages", () => {
    const l = labels(buildMenuForUser(user("technical-official", none)));
    for (const x of ["Injuries", "Player Draft", "Player pool", "Selection Appeals"]) expect(l, x).not.toContain(x);
    for (const x of ["Live scorer", "Match reports", "Incidents"]) expect(l, x).toContain(x);
  });
});
