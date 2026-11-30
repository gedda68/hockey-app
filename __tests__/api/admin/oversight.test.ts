import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeDb } from "../../helpers/fakeDb";

let current: ReturnType<typeof fakeDb>;
let role = "association-admin";
let scopeOk = true;

vi.mock("@/lib/mongodb", () => ({ default: { then: (res: (c: unknown) => unknown) => Promise.resolve({ db: () => current.db }).then(res) } }));
vi.mock("@/lib/access/enforce", () => ({ areaGuard: async () => null }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ userId: "u1", role }) }));
vi.mock("@/lib/auth/middleware", () => ({ requireResourceAccess: async () => (scopeOk ? { user: {} } : { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) }) }));
vi.mock("@/lib/health/clubReport", () => ({
  buildClubHealth: async () => ({ checkedAt: "", totals: { members: 2, activeMembers: 2, teams: 1 }, score: 70, checks: [
    { id: "blue_card", title: "Blue cards", severity: "high", why: "", count: 2, issues: [{ name: "Jo Bloggs", memberId: "m1", detail: "expired" }] },
    { id: "contacts", title: "Contacts", severity: "low", why: "", count: 0, issues: [] },
  ] }),
}));

import { GET } from "@/app/api/admin/associations/[associationId]/oversight/route";

const get = (q = "") => GET(new NextRequest(`http://x/api/admin/associations/state/oversight${q}`), { params: Promise.resolve({ associationId: "state" }) });

beforeEach(() => {
  role = "association-admin"; scopeOk = true;
  current = fakeDb({
    associations: [{ associationId: "state", name: "State HA" }, { associationId: "metro", name: "Metro HA", hierarchy: ["state"] }, { associationId: "other", name: "Other HA" }],
    clubs: [{ id: "c1", name: "Alpha HC", parentAssociationId: "state", logo: "/a.png", feeSchedule: [{}], onboarding: { via: "onboarding" } }, { id: "c2", name: "Beta HC", parentAssociationId: "metro" }, { id: "c3", name: "Gamma HC", parentAssociationId: "other" }],
    members: [{ memberId: "m1", membership: { clubId: "c1", status: "active" }, personalInfo: { firstName: "Jo", lastName: "Bloggs" } }, { memberId: "m2", membership: { clubId: "c2", status: "active" } }, { memberId: "m3", membership: { clubId: "c3" } }],
    teams: [{ teamId: "t1", clubId: "c1" }], club_incidents: [{ clubId: "c1", status: "open" }], privacy_incidents: [{ clubId: "c1", status: "reported" }, { clubId: "c2", status: "closed" }], integrity_cases: [{ clubId: "c2", status: "lodged" }],
    users: [{ clubId: "c1", roles: [{ role: "club-admin" }], lastLogin: "2026-12-01" }],
  });
});

describe("oversight", () => {
  it("lists clubs under the association and its sub-associations, not other bodies' clubs", async () => {
    const j = await (await get()).json();
    expect(j.clubs.map((c: { clubId: string }) => c.clubId)).toEqual(["c1", "c2"]);
    expect(j.totals).toMatchObject({ clubs: 2, members: 2, teams: 1, openIncidents: 1, openBreaches: 1, openCases: 1 });
    const a = j.clubs[0];
    expect(a).toMatchObject({ members: 1, openIncidents: 1, openBreaches: 1, newlyOnboarded: true });
    expect(a.setup.steps.find((s: { key: string }) => s.key === "admin").done).toBe(true);
    expect(a.setup.steps.find((s: { key: string }) => s.key === "branding").done).toBe(true);
  });

  it("gives counts and a traffic light for a club, never names or detail", async () => {
    const res = await get("?clubId=c1");
    const j = await res.json();
    expect(j.light).toBe("red");
    expect(j.checks.find((c: { id: string }) => c.id === "blue_card").count).toBe(2);
    expect(JSON.stringify(j)).not.toContain("Bloggs");
    expect(JSON.stringify(j)).not.toContain("m1");
  });

  it("won't check a club outside the association", async () => {
    expect((await get("?clubId=c3")).status).toBe(404);
  });

  it("keeps club-level roles and out-of-scope users out", async () => {
    role = "club-admin";
    expect((await get()).status).toBe(403);
    role = "association-admin"; scopeOk = false;
    expect((await get()).status).toBe(403);
  });

  it("lists the member list without exposing anyone's name", async () => {
    expect(JSON.stringify(await (await get()).json())).not.toContain("Bloggs");
  });
});
