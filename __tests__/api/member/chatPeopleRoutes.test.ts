// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";

type Fn = ReturnType<typeof vi.fn>;
const cols: Record<string, Record<string, Fn>> = {};
const col = (n: string) => (cols[n] ??= { findOne: vi.fn(), find: vi.fn(), insertOne: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn(), countDocuments: vi.fn() });
let session: { memberId?: string } | null;
const contacts = vi.hoisted(() => ({ ids: new Set<string>() }));

vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => session }));
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => ({ collection: (n: string) => col(n) }) }));
vi.mock("@/lib/chat/groups", async (orig) => ({ ...(await orig<typeof import("@/lib/chat/groups")>()), ensureMemberGroups: async () => ({ wanted: [], minor: false }) }));
vi.mock("@/lib/chat/contacts", async (orig) => ({ ...(await orig<typeof import("@/lib/chat/contacts")>()), contactIds: async () => contacts.ids }));

import { POST as createChat } from "@/app/api/member/chat/groups/route";
import { POST as addMembers } from "@/app/api/member/chat/groups/[groupId]/members/route";
import { PATCH as setRole, DELETE as removeMember } from "@/app/api/member/chat/groups/[groupId]/members/[memberId]/route";

const req = (method: string, body?: unknown) => new NextRequest("http://localhost/x", { method, body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json" } });
const person = (id: string, dob: string) => ({ memberId: id, personalInfo: { firstName: id, lastName: "Smith", dateOfBirth: dob } });
const kid = { ...person("KID", "2016-01-01"), personalInfo: { ...person("KID", "2016-01-01").personalInfo, relatedMembers: [{ memberId: "MUM", relationshipType: "mother" }] } };
const arr = (rows: unknown[]) => ({ toArray: async () => rows, limit: () => ({ toArray: async () => rows }) });

beforeEach(() => {
  session = { memberId: "ME" };
  contacts.ids = new Set(["ADULT", "TEEN", "KID"]);
  for (const c of Object.values(cols)) Object.values(c).forEach((f) => f.mockReset());
  col("members").findOne.mockResolvedValue(person("ME", "1985-01-01"));
  col("members").find.mockReturnValue(arr([person("ADULT", "1990-01-01"), person("TEEN", "2009-01-01"), kid]));
});

describe("starting chats", () => {
  it("makes a group with me as administrator and invites only contacts aged 16+", async () => {
    const res = await createChat(req("POST", { kind: "group", name: "Social", memberIds: ["ADULT", "TEEN", "KID", "STRANGER"] }));
    const j = await res.json();
    expect(j.invited).toBe(4); // adult, teen, the child and the child's mother
    expect(col("chat_members").insertOne.mock.calls[0][0]).toMatchObject({ memberId: "ME", role: "moderator", status: "active" });
    const invited = col("chat_members").insertOne.mock.calls.slice(1).map((c) => c[0]);
    expect(invited.map((d) => d.memberId).sort()).toEqual(["ADULT", "KID", "MUM", "TEEN"]);
    expect(invited.find((d) => d.memberId === "MUM")?.role).toBe("guardian");
    expect(invited.every((d) => d.status === "invited")).toBe(true);
  });
  it("skips a child with no parent or guardian on record", async () => {
    col("members").find.mockReturnValue(arr([person("KID", "2016-01-01")]));
    const j = await (await createChat(req("POST", { kind: "group", name: "Social", memberIds: ["KID"] }))).json();
    expect(j.invited).toBe(0);
  });
  it("won't let someone under 16 start chats or groups", async () => {
    col("members").findOne.mockResolvedValue(person("ME", "2014-01-01"));
    expect((await createChat(req("POST", { kind: "group", name: "x", memberIds: [] }))).status).toBe(403);
    expect(col("chat_groups").insertOne).not.toHaveBeenCalled();
  });
  it("opens a private chat with a 16+ contact, who is invited", async () => {
    col("members").find.mockReturnValue(arr([person("TEEN", "2009-01-01")]));
    col("members").findOne.mockResolvedValue(person("ME", "1985-01-01"));
    const j = await (await createChat(req("POST", { kind: "direct", memberId: "TEEN" }))).json();
    expect(j.groupId).toBe("dm:ME:TEEN");
    expect(j.waitingForGuardian).toBe(false);
  });
  it("a private chat with a child under 16 invites their parent or guardian too, and refuses if none is on record", async () => {
    col("members").find.mockReturnValue(arr([kid]));
    const j = await (await createChat(req("POST", { kind: "direct", memberId: "KID" }))).json();
    expect(j.waitingForGuardian).toBe(true);
    const roles = col("chat_members").updateOne.mock.calls.map((c) => [c[0].memberId, c[1].$setOnInsert?.role]);
    expect(roles).toContainEqual(["MUM", "guardian"]);
    col("members").find.mockReturnValue(arr([person("KID", "2016-01-01")]));
    expect((await createChat(req("POST", { kind: "direct", memberId: "KID" }))).status).toBe(403);
  });
});

describe("administrators and members", () => {
  const ctx = (memberId = "ADULT") => ({ params: Promise.resolve({ groupId: "g1", memberId }) });
  const gctx = { params: Promise.resolve({ groupId: "g1" }) };
  function asRole(role: string, admins: string[], kind = "group") {
    col("chat_groups").findOne.mockResolvedValue({ groupId: "g1", kind });
    col("chat_members").findOne.mockImplementation(async (f: { memberId: string }) => ({ groupId: "g1", memberId: f.memberId, role: f.memberId === "ME" ? role : "member", auto: false }));
    col("chat_members").find.mockReturnValue(arr(admins.map((memberId) => ({ memberId }))));
  }
  it("only an administrator can invite", async () => {
    asRole("member", ["X"]);
    expect((await addMembers(req("POST", { memberIds: ["ADULT"] }), gctx)).status).toBe(403);
  });
  it("invites eligible people, who join when they accept", async () => {
    asRole("moderator", ["ME"]);
    col("chat_members").find.mockReturnValue(arr([]));
    col("chat_members").countDocuments.mockResolvedValue(3);
    col("members").find.mockReturnValue(arr([person("ADULT", "1990-01-01"), person("NOGUARDIAN", "2016-01-01")]));
    contacts.ids = new Set(["ADULT", "NOGUARDIAN"]);
    const j = await (await addMembers(req("POST", { memberIds: ["ADULT", "NOGUARDIAN"] }), gctx)).json();
    expect(j.invited).toBe(1);
    expect(col("chat_members").updateOne.mock.calls[0][1].$set).toMatchObject({ memberId: "ADULT", status: "invited" });
  });
  it("lets an administrator nominate another administrator", async () => {
    asRole("moderator", ["ME"]);
    expect((await setRole(req("PATCH", { role: "moderator" }), ctx())).status).toBe(200);
    expect(col("chat_members").updateOne.mock.calls[0][1].$set).toMatchObject({ role: "moderator", manualRole: true });
  });
  it("won't remove, demote or let leave the last administrator", async () => {
    asRole("moderator", ["ME"]);
    expect((await setRole(req("PATCH", { role: "member" }), ctx("ME"))).status).toBe(409);
    expect((await removeMember(req("DELETE"), ctx("ME"))).status).toBe(409);
    asRole("moderator", ["ME", "ADULT"]);
    expect((await removeMember(req("DELETE"), ctx("ME"))).status).toBe(200);
  });
  it("remove keeps a roster place as removed so the roster doesn't re-add them", async () => {
    asRole("moderator", ["ME"]);
    col("chat_members").findOne.mockImplementation(async (f: { memberId: string }) => ({ groupId: "g1", memberId: f.memberId, role: f.memberId === "ME" ? "moderator" : "member", auto: f.memberId === "ADULT" }));
    expect((await removeMember(req("DELETE"), ctx("ADULT"))).status).toBe(200);
    expect(col("chat_members").updateOne.mock.calls[0][1].$set.status).toBe("removed");
    expect(col("chat_members").deleteOne).not.toHaveBeenCalled();
  });
  it("members can't remove other people but can leave", async () => {
    asRole("member", ["X"]);
    expect((await removeMember(req("DELETE"), ctx("ADULT"))).status).toBe(403);
    expect((await removeMember(req("DELETE"), ctx("ME"))).status).toBe(200);
  });
});
