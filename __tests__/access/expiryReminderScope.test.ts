/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { fakeMongo } from "../helpers/fakeMongo";

let db: any; let data: Record<string, any[]>; let session: any; const sent: any[] = [];
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => db, default: Promise.resolve({ db: () => db }), getDatabaseName: () => "x" }));
vi.mock("@/lib/auth/sessionFreshness", () => ({ getFreshSession: async () => session }));
vi.mock("@/lib/auth/middleware", () => ({ requirePermission: async () => ({ user: {} }) }));
vi.mock("@/lib/access/enforce", () => ({ areaGuard: async () => null }));
vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: any) => h }));
vi.mock("@/lib/email/client", () => ({ APP_URL: "http://x", sendEmail: async (m: any) => { sent.push(m); return { success: true }; } }));

const { POST } = await import("@/app/api/admin/roles/expiry-reminder/route");
const call = (rows: any[]) => POST(new NextRequest("http://x/api/admin/roles/expiry-reminder", { method: "POST", body: JSON.stringify({ rows }), headers: { "content-type": "application/json" } }));

beforeEach(() => {
  sent.length = 0;
  session = { role: "club-admin", clubId: "club-a", associationId: "assoc-a" };
  data = {
    clubs: [{ id: "club-a", parentAssociationId: "assoc-a" }, { id: "club-b", parentAssociationId: "assoc-b" }],
    members: [
      { _id: "507f1f77bcf86cd799439011", contact: { primaryEmail: "mine@x.com" }, roles: [{ scopeType: "club", scopeId: "club-a", active: true }] },
      { _id: "507f1f77bcf86cd799439012", contact: { primaryEmail: "theirs@x.com" }, roles: [{ scopeType: "club", scopeId: "club-b", active: true }] },
    ],
    reminder_log: [],
  };
  db = fakeMongo(data);
});

describe("expiry reminders only go to your own organisation's members, at their own address", () => {
  it("sends to a member of your club, using the address on file (not the one in the request)", async () => {
    const r = await (await call([{ memberId: "507f1f77bcf86cd799439011", memberName: "Me", email: "attacker@evil.com", roleLabel: "Coach", daysUntilExpiry: 10 }])).json();
    expect(r.sent).toBe(1);
    expect(sent[0].to).toBe("mine@x.com");
  });
  it("won't send for another club's member", async () => {
    const r = await (await call([{ memberId: "507f1f77bcf86cd799439012", memberName: "Them", email: "theirs@x.com", roleLabel: "Coach", daysUntilExpiry: 10 }])).json();
    expect(r.sent).toBe(0);
    expect(r.results[0].reason).toMatch(/not a member of your organisation/);
    expect(sent).toHaveLength(0);
  });
  it("won't send to an unknown member id", async () => {
    const r = await (await call([{ memberId: "nope", memberName: "X", email: "x@x.com", roleLabel: "Coach", daysUntilExpiry: 10 }])).json();
    expect(r.sent).toBe(0);
  });
});
