/* eslint-disable @typescript-eslint/no-unused-vars -- handler stubs ignore their arguments */
import { describe, it, expect, vi, beforeEach } from "vitest";

const logged: Record<string, unknown>[] = [];
vi.mock("@/lib/audit/platformAuditLog", () => ({ logPlatformAudit: async (e: Record<string, unknown>) => { logged.push(e); } }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ userId: "u1", email: "a@b.c", role: "club-admin", clubId: "club-a", associationId: "bha" }) }));

import { auditedRoute, routePattern, entityTypeOf } from "@/lib/audit/auditedRoute";

const jsonReq = (url: string, body: unknown, method = "PATCH") =>
  new Request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

beforeEach(() => { logged.length = 0; });

describe("routePattern / entityTypeOf", () => {
  it("names dynamic segments and picks the entity", () => {
    const p = routePattern("/api/admin/clubs/c1/members/m9", { clubId: "c1", memberId: "m9" });
    expect(p).toBe("/api/admin/clubs/[clubId]/members/[memberId]");
    expect(entityTypeOf(p)).toBe("clubs");
    expect(entityTypeOf("/api/member/my-profile")).toBe("member");
  });
});

describe("auditedRoute", () => {
  it("logs a successful change with fields (not values), scope and actor", async () => {
    const h = auditedRoute(async (_r: Request, _c: { params: Promise<{ clubId: string; memberId: string }> }) => new Response("{}", { status: 200 }));
    const res = await h(jsonReq("http://x/api/admin/clubs/c1/members/m9", { firstName: "Secret", action: "accept" }), { params: Promise.resolve({ clubId: "c1", memberId: "m9" }) });
    expect(res.status).toBe(200);
    expect(logged).toHaveLength(1);
    const e = logged[0] as { action: string; resourceId: string; scope: unknown; actorScope: unknown; metadata: { fields: string[] } };
    expect(e.action).toBe("PATCH /api/admin/clubs/[clubId]/members/[memberId] (accept)");
    expect(e.resourceId).toBe("m9");
    expect(e.scope).toEqual({ clubId: "c1" });
    expect(e.actorScope).toMatchObject({ role: "club-admin", clubId: "club-a" });
    expect(e.metadata.fields).toEqual(["firstName", "action"]);
    expect(JSON.stringify(e)).not.toContain("Secret");
  });
  it("does not log failed requests", async () => {
    const h = auditedRoute(async (_r: Request) => new Response("no", { status: 403 }));
    await h(jsonReq("http://x/api/admin/clubs", { a: 1 }, "POST"));
    expect(logged).toHaveLength(0);
  });
  it("never changes the response when logging breaks, and tolerates non-request args", async () => {
    const h = auditedRoute(async (_r: unknown) => new Response("ok", { status: 201 }));
    const res = await h({ json: async () => ({}) } as unknown);
    expect(res.status).toBe(201);
  });
  it("still hands the handler a readable body", async () => {
    const h = auditedRoute(async (r: Request) => new Response(JSON.stringify(await r.json())));
    const res = await h(jsonReq("http://x/api/admin/news", { title: "t" }, "POST"));
    expect(await res.json()).toEqual({ title: "t" });
  });
});
