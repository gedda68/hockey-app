// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";

type Fn = ReturnType<typeof vi.fn>;
const cols: Record<string, Record<string, Fn>> = {};
const col = (n: string) => (cols[n] ??= { findOne: vi.fn(), find: vi.fn(), insertOne: vi.fn(), updateOne: vi.fn(), countDocuments: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() });
let session: { memberId?: string } | null;

vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => session }));
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => ({ collection: (n: string) => col(n) }) }));

import { GET, POST } from "@/app/api/member/chat/groups/[groupId]/messages/route";
import { PATCH } from "@/app/api/member/chat/groups/[groupId]/messages/[messageId]/route";

const ctx = { params: Promise.resolve({ groupId: "g1" }) };
const req = (method: string, body?: unknown) => new NextRequest("http://localhost/x", { method, body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json" } });
const adult = { personalInfo: { firstName: "Alex", lastName: "Jones", dateOfBirth: "1985-01-01" } };
const kid = { memberId: "M1", personalInfo: { firstName: "Sam", lastName: "Kelly", dateOfBirth: "2015-01-01", relatedMembers: [{ memberId: "MUM", relationshipType: "mother" }] } };
const guardianIn = (yes: boolean) => col("chat_members").find.mockReturnValue({ toArray: async () => (yes ? [{ groupId: "g1" }] : []) });

function setup(profile: unknown, hasStaff = true, role = "member") {
  col("chat_members").findOne.mockResolvedValue({ groupId: "g1", memberId: "M1", role });
  col("chat_groups").findOne.mockResolvedValue({ groupId: "g1", name: "U12", hasStaff });
  col("members").findOne.mockResolvedValue(profile);
}

beforeEach(() => {
  process.env.CHAT_ENCRYPTION_KEY = "a-very-long-random-test-key-0123456789abcdef";
  session = { memberId: "M1" };
  for (const c of Object.values(cols)) Object.values(c).forEach((f) => f.mockReset());
  col("chat_messages").countDocuments.mockResolvedValue(0);
  col("chat_messages").insertOne.mockResolvedValue({});
  col("chat_members").updateOne.mockResolvedValue({});
  setup(adult);
});

describe("chat messages API", () => {
  it("needs a signed-in member and a place in the chat", async () => {
    session = null;
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(401);
    session = { memberId: "M1" };
    col("chat_members").findOne.mockResolvedValue(null);
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(404);
    expect((await GET(req("GET"), ctx)).status).toBe(404);
  });

  it("stores the message encrypted, with no plain text anywhere in the document", async () => {
    const res = await POST(req("POST", { text: "secret plan https://example.com/x" }), ctx);
    expect(res.status).toBe(200);
    const doc = col("chat_messages").insertOne.mock.calls[0][0];
    expect(JSON.stringify(doc)).not.toMatch(/secret plan|example\.com|Alex|Jones/);
    expect(doc.sealed.startsWith("enc1.")).toBe(true);
    expect(doc.senderId).toBe("M1");
    expect(new Date(doc.expiresAt).getTime()).toBeGreaterThan(Date.now() + 300 * 86_400_000);
  });

  it("refuses to send, and stores nothing, when no encryption key is set", async () => {
    delete process.env.CHAT_ENCRYPTION_KEY;
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(503);
    expect(col("chat_messages").insertOne).not.toHaveBeenCalled();
  });

  it("shuts an under-16 out of a chat until a parent or guardian is in it", async () => {
    setup(kid, true);
    guardianIn(false);
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(404);
    expect((await GET(req("GET"), ctx)).status).toBe(404);
    expect(col("chat_messages").insertOne).not.toHaveBeenCalled();
    guardianIn(true);
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(200);
  });

  it("keeps young players out of a team chat with no adult staff, and labels them by initial", async () => {
    guardianIn(true);
    setup(kid, false);
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(403);
    setup(kid, true);
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(200);
    const { sealed } = col("chat_messages").insertOne.mock.calls[0][0];
    const { openMessage } = await import("@/lib/chat/crypto");
    const m = openMessage(sealed, "g1", col("chat_messages").insertOne.mock.calls[0][0].messageId);
    expect(m?.n).toBe("Sam K.");
  });

  it("slows someone sending too fast and rejects empty messages", async () => {
    col("chat_messages").countDocuments.mockResolvedValue(20);
    expect((await POST(req("POST", { text: "hi" }), ctx)).status).toBe(429);
    col("chat_messages").countDocuments.mockResolvedValue(0);
    expect((await POST(req("POST", { text: " " }), ctx)).status).toBe(400);
  });

  it("reads messages back decrypted and marks the chat read", async () => {
    await POST(req("POST", { text: "hello team" }), ctx);
    const row = col("chat_messages").insertOne.mock.calls[0][0];
    col("chat_messages").find.mockReturnValue({ sort: () => ({ limit: () => ({ toArray: async () => [row] }) }) });
    const j = await (await GET(req("GET"), ctx)).json();
    expect(j.messages[0]).toMatchObject({ text: "hello team", senderName: "Alex Jones", mine: true });
    expect(j.encrypted).toBe(true);
    expect(col("chat_members").updateOne).toHaveBeenCalled();
  });

  it("lets only the sender or a moderator remove a message, wiping its text", async () => {
    const pctx = { params: Promise.resolve({ groupId: "g1", messageId: "m1" }) };
    col("chat_messages").findOne.mockResolvedValue({ messageId: "m1", groupId: "g1", senderId: "M2", sealed: "enc1.x", reactions: {} });
    expect((await PATCH(req("PATCH", { action: "delete" }), pctx)).status).toBe(403);
    setup(adult, true, "moderator");
    expect((await PATCH(req("PATCH", { action: "delete" }), pctx)).status).toBe(200);
    expect(col("chat_messages").updateOne.mock.calls[0][1].$set).toMatchObject({ sealed: "", deletedBy: "M1" });
  });

  it("records reactions and reports", async () => {
    const pctx = { params: Promise.resolve({ groupId: "g1", messageId: "m1" }) };
    col("chat_messages").findOne.mockResolvedValue({ messageId: "m1", groupId: "g1", senderId: "M2", sealed: "enc1.x", reactions: {} });
    expect((await PATCH(req("PATCH", { action: "react", emoji: "👍" }), pctx)).status).toBe(200);
    expect(col("chat_messages").updateOne.mock.calls[0][1].$set.reactions).toEqual({ "👍": ["M1"] });
    expect((await PATCH(req("PATCH", { action: "react", emoji: "<b>" }), pctx)).status).toBe(400);
    expect((await PATCH(req("PATCH", { action: "report", reason: "rude" }), pctx)).status).toBe(200);
    expect(col("chat_reports").insertOne).toHaveBeenCalled();
  });
});
