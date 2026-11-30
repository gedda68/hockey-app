import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeDb } from "../../helpers/fakeDb";

let current: ReturnType<typeof fakeDb>;
let role = "super-admin";
let scopeOk = true;

vi.mock("@/lib/mongodb", () => ({ default: { then: (res: (c: unknown) => unknown) => Promise.resolve({ db: () => current.db }).then(res) } }));
vi.mock("@/lib/access/enforce", () => ({ areaGuard: async () => null }));
vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/audit/platformAuditLog", () => ({ logPlatformAudit: async () => undefined }));
vi.mock("@/lib/auth/middleware", () => ({
  requirePermission: async () => ({ user: { userId: "u-actor", email: "a@x.com", role, permissions: [] } }),
  requireResourceAccess: async () => (scopeOk ? { user: {} } : { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) }),
}));

import { POST } from "@/app/api/admin/onboarding/route";

const post = (body: unknown) => POST(new NextRequest("http://x/api/admin/onboarding", { method: "POST", body: JSON.stringify(body) }));
const club = { kind: "club", name: "Northside HC", id: "northside-hc", parentAssociationId: "bha", admin: { firstName: "Sam", lastName: "Lee", email: "Sam@Example.com" } };

beforeEach(() => {
  role = "super-admin"; scopeOk = true;
  current = fakeDb({ associations: [{ associationId: "bha", name: "Brisbane HA", hierarchy: [] }], clubs: [], users: [] });
});

describe("onboarding", () => {
  it("creates a club, its positions and a first administrator with a one-time password", async () => {
    const res = await post(club);
    expect(res.status).toBe(201);
    const j = await res.json();
    expect(j.admin.oneTimePassword).toMatch(/^[a-zA-Z2-9]{14}$/);
    expect(j.admin.role).toBe("club-admin");
    const c = current.data.clubs[0];
    expect(c).toMatchObject({ id: "northside-hc", slug: "northside-hc", parentAssociationId: "bha" });
    expect(c.committeePositions).toContain("Treasurer");
    const u = current.data.users[0];
    expect(u).toMatchObject({ email: "sam@example.com", role: "club-admin", clubId: "northside-hc", associationId: "bha", forcePasswordChange: true });
    expect(u.passwordHash).not.toBe(j.admin.oneTimePassword);
    expect(JSON.stringify(u)).not.toContain(j.admin.oneTimePassword);
  });

  it("gives an existing login the role and leaves its password alone", async () => {
    current.data.users.push({ userId: "user-sam", username: "sam", email: "sam@example.com", passwordHash: "keep", roles: [] });
    const j = await (await post(club)).json();
    expect(j.admin).toMatchObject({ existingLogin: true, oneTimePassword: null, username: "sam" });
    expect(current.data.users).toHaveLength(1);
    expect(current.data.users[0].passwordHash).toBe("keep");
    expect(current.data.users[0].roles[0]).toMatchObject({ role: "club-admin", scopeType: "club", scopeId: "northside-hc" });
  });

  it("creates nothing when the web address or username is taken", async () => {
    current.data.clubs.push({ id: "northside-hc" });
    expect((await post(club)).status).toBe(409);
    current.data.clubs.length = 0;
    current.data.users.push({ userId: "x", username: "northside-hc-admin", email: "other@x.com" });
    expect((await post(club)).status).toBe(409);
    expect(current.data.clubs).toHaveLength(0);
  });

  it("rejects bad input and unknown parents", async () => {
    expect((await post({ ...club, admin: { ...club.admin, email: "nope" } })).status).toBe(400);
    expect((await post({ ...club, parentAssociationId: "ghost" })).status).toBe(404);
    expect(current.data.clubs).toHaveLength(0);
  });

  it("builds an association with default positions and hierarchy, and blocks a top-level one for non-super-admins", async () => {
    const a = { kind: "association", name: "North HA", id: "north-ha", code: "NHA", parentAssociationId: "bha", admin: club.admin };
    const j = await (await post(a)).json();
    expect(j.admin.role).toBe("association-admin");
    const doc = current.data.associations.find((x) => x.associationId === "north-ha");
    expect(doc).toMatchObject({ level: 1, hierarchy: ["bha"] });
    expect(doc?.positions.length).toBeGreaterThan(3);
    role = "association-admin";
    expect((await post({ ...a, id: "top-ha", code: "TOP", parentAssociationId: undefined })).status).toBe(403);
  });

  it("refuses when the caller has no access to the parent association", async () => {
    scopeOk = false;
    expect((await post(club)).status).toBe(403);
    expect(current.data.clubs).toHaveLength(0);
  });
});
