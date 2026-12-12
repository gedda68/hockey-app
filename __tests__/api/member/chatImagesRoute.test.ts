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

import { POST as upload } from "@/app/api/member/chat/groups/[groupId]/attachments/route";
import { GET as view } from "@/app/api/member/chat/groups/[groupId]/attachments/[attachmentId]/route";
import { POST as send } from "@/app/api/member/chat/groups/[groupId]/messages/route";

const ctx = { params: Promise.resolve({ groupId: "g1" }) };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const formReq = (bytes: Buffer, name = "p.png") => { const f = new FormData(); f.append("file", new File([new Uint8Array(bytes)], name)); return new NextRequest("http://localhost/x", { method: "POST", body: f }); };

beforeEach(() => {
  process.env.CHAT_ENCRYPTION_KEY = "a-very-long-random-test-key-0123456789abcdef";
  session = { memberId: "M1" };
  for (const c of Object.values(cols)) Object.values(c).forEach((f) => f.mockReset());
  col("chat_members").findOne.mockResolvedValue({ groupId: "g1", memberId: "M1", role: "member" });
  col("chat_groups").findOne.mockResolvedValue({ groupId: "g1", kind: "group", name: "G", hasStaff: true });
  col("members").findOne.mockResolvedValue({ personalInfo: { firstName: "A", lastName: "B", dateOfBirth: "1985-01-01" } });
  col("chat_attachments").countDocuments.mockResolvedValue(0);
  col("chat_messages").countDocuments.mockResolvedValue(0);
});

describe("chat pictures API", () => {
  it("stores a real picture encrypted", async () => {
    const j = await (await upload(formReq(PNG), ctx)).json();
    expect(j.attachmentId).toMatch(/^att-/);
    const doc = col("chat_attachments").insertOne.mock.calls[0][0];
    expect(doc.mime).toBe("image/png");
    expect(Buffer.from(doc.data).includes(PNG)).toBe(false);
    expect(doc.linked).toBe(false);
  });
  it("refuses anything that isn't a picture by its bytes, even if named .png", async () => {
    expect((await upload(formReq(Buffer.from("<svg onload=alert(1)></svg>-----------"), "x.png"), ctx)).status).toBe(415);
    expect(col("chat_attachments").insertOne).not.toHaveBeenCalled();
  });
  it("refuses oversized pictures and non-members", async () => {
    expect((await upload(formReq(Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)])), ctx)).status).toBe(413);
    col("chat_members").findOne.mockResolvedValue(null);
    expect((await upload(formReq(PNG), ctx)).status).toBe(404);
  });
  it("sends a picture message only with the sender's own unsent upload, and marks it sent", async () => {
    col("chat_attachments").findOne.mockResolvedValue(null);
    const body = (imageId: string) => new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify({ imageId }), headers: { "content-type": "application/json" } });
    expect((await send(body("att-x"), ctx)).status).toBe(400);
    col("chat_attachments").findOne.mockResolvedValue({ attachmentId: "att-x" });
    expect((await send(body("att-x"), ctx)).status).toBe(200);
    expect(col("chat_attachments").updateOne.mock.calls[0][1].$set.linked).toBe(true);
    expect(JSON.stringify(col("chat_messages").insertOne.mock.calls[0][0])).not.toContain("att-x");
  });
  it("shows a picture only to people in the chat, decrypted, with safe headers", async () => {
    const up = await upload(formReq(PNG), ctx);
    const doc = col("chat_attachments").insertOne.mock.calls[0][0];
    col("chat_attachments").findOne.mockResolvedValue(doc);
    const r = await view(new NextRequest("http://localhost/x"), { params: Promise.resolve({ groupId: "g1", attachmentId: (await up.json().catch(() => ({}))).attachmentId ?? doc.attachmentId }) });
    expect(r.status).toBe(200);
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await r.arrayBuffer()).equals(PNG)).toBe(true);
    col("chat_members").findOne.mockResolvedValue(null);
    expect((await view(new NextRequest("http://localhost/x"), { params: Promise.resolve({ groupId: "g1", attachmentId: doc.attachmentId }) })).status).toBe(404);
  });
});
