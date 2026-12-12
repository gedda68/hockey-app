// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";

type Fn = ReturnType<typeof vi.fn>;
const cols: Record<string, Record<string, Fn>> = {};
const col = (n: string) => (cols[n] ??= { findOne: vi.fn(), find: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn(), deleteMany: vi.fn() });
let session: Record<string, unknown> | null;
const scope = vi.hoisted(() => ({ allow: false }));
vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => session }));
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => ({ collection: (n: string) => col(n) }) }));
vi.mock("@/lib/auth/scopeGuard", () => ({ assertScopeMatch: async () => (scope.allow ? null : ({ status: 403 } as unknown)) }));

import { GET } from "@/app/api/member/chat/reports/route";
import { PATCH } from "@/app/api/member/chat/reports/[reportId]/route";
import { sealMessage } from "@/lib/chat/crypto";

const arr = (rows: unknown[]) => ({ toArray: async () => rows, sort: () => ({ limit: () => ({ toArray: async () => rows }) }) });
const req = (body: unknown) => new NextRequest("http://localhost/x", { method: "PATCH", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const ctx = { params: Promise.resolve({ reportId: "r1" }) };

beforeEach(() => {
  process.env.CHAT_ENCRYPTION_KEY = "a-very-long-random-test-key-0123456789abcdef";
  scope.allow = false;
  session = { userId: "u1", memberId: "ME", role: "member" };
  for (const c of Object.values(cols)) Object.values(c).forEach((f) => f.mockReset());
  const sealed = sealMessage({ t: "rude words", n: "Sam K." }, "g1", "m1");
  col("chat_reports").find.mockReturnValue(arr([{ reportId: "r1", groupId: "g1", messageId: "m1", reason: "rude", sealed, status: "open", createdAt: "2026-12-12T00:00:00Z" }]));
  col("chat_reports").findOne.mockResolvedValue({ reportId: "r1", groupId: "g1", messageId: "m1", status: "open" });
  col("chat_groups").find.mockReturnValue(arr([{ groupId: "g1", name: "U12", kind: "team", clubId: "c1" }]));
  col("chat_groups").findOne.mockResolvedValue({ groupId: "g1", name: "U12", kind: "team", clubId: "c1" });
  col("chat_members").find.mockReturnValue(arr([{ groupId: "g1", memberId: "ME" }]));
});

describe("chat reports", () => {
  it("shows a group administrator the reported message, decrypted, without the reporter", async () => {
    const j = await (await GET()).json();
    expect(j.reports).toHaveLength(1);
    expect(j.reports[0].message).toMatchObject({ senderName: "Sam K.", text: "rude words" });
    expect(JSON.stringify(j)).not.toContain("reportedBy");
  });
  it("shows nothing to someone who isn't an administrator of the group or of its club", async () => {
    col("chat_members").find.mockReturnValue(arr([]));
    expect((await (await GET()).json()).reports).toEqual([]);
    expect((await PATCH(req({ action: "dismiss" }), ctx)).status).toBe(404);
  });
  it("lets a club administrator see their club's team chats", async () => {
    col("chat_members").find.mockReturnValue(arr([]));
    session = { userId: "u2", role: "club-admin" };
    scope.allow = true;
    expect((await (await GET()).json()).reports).toHaveLength(1);
  });
  it("removes the message and the person, keeping the record, but not the only administrator", async () => {
    col("chat_messages").findOne.mockResolvedValue({ senderId: "KID", messageId: "m1" });
    col("chat_members").find.mockReturnValueOnce(arr([{ groupId: "g1", memberId: "ME" }])).mockReturnValueOnce(arr([{ memberId: "ME" }, { memberId: "COACH" }]));
    col("chat_members").findOne.mockResolvedValue({ memberId: "KID", auto: true });
    expect((await PATCH(req({ action: "remove-person" }), ctx)).status).toBe(200);
    expect(col("chat_members").updateOne.mock.calls[0][1].$set.status).toBe("removed");
    expect(col("chat_messages").updateOne.mock.calls[0][1].$set).toMatchObject({ sealed: "" });
    expect(col("chat_reports").updateOne.mock.calls[0][1].$set).toMatchObject({ status: "actioned", action: "remove-person" });
    // the sender is the only administrator
    for (const c of Object.values(cols)) Object.values(c).forEach((f) => f.mockClear());
    col("chat_members").find.mockReturnValueOnce(arr([{ groupId: "g1", memberId: "ME" }])).mockReturnValueOnce(arr([{ memberId: "KID" }]));
    expect((await PATCH(req({ action: "remove-person" }), ctx)).status).toBe(409);
  });
  it("dismisses without touching the message", async () => {
    expect((await PATCH(req({ action: "dismiss" }), ctx)).status).toBe(200);
    expect(col("chat_messages").updateOne).not.toHaveBeenCalled();
    expect(col("chat_reports").updateOne.mock.calls[0][1].$set.status).toBe("dismissed");
  });
});
