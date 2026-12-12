// @vitest-environment node
import { vi, describe, it, expect, beforeEach } from "vitest";

type Fn = ReturnType<typeof vi.fn>;
const cols: Record<string, Record<string, Fn>> = {};
const col = (n: string) => (cols[n] ??= { findOne: vi.fn(), find: vi.fn(), updateOne: vi.fn() });
const locked = vi.hoisted(() => ({ ids: new Set<string>() }));
const push = vi.hoisted(() => ({ send: vi.fn(async () => undefined), on: false }));
vi.mock("@/lib/chat/server", () => ({ lockedGroupIds: async (_db: unknown, memberId: string, ids: string[]) => (locked.ids.has(memberId) ? new Set(ids) : new Set()) }));
vi.mock("@/lib/notifications/senders/push", () => ({ pushConfigured: () => push.on, sendNotificationPush: push.send }));

import { notifyChatMessage, notifyChatReport } from "@/lib/chat/notify";

const db = { collection: (n: string) => col(n) } as never;
const arr = (rows: unknown[]) => ({ limit: () => ({ toArray: async () => rows }), toArray: async () => rows });
const pushOn = { categories: { chat: { inApp: true, push: true } } };

beforeEach(() => {
  locked.ids = new Set(); push.on = false; push.send.mockClear();
  for (const c of Object.values(cols)) Object.values(c).forEach((f) => f.mockReset());
  col("chat_groups").findOne.mockResolvedValue({ groupId: "g1", kind: "team", name: "Home HC · U12" });
  col("chat_members").find.mockReturnValue(arr([{ memberId: "A", lastReadAt: "t1" }, { memberId: "B", lastReadAt: "t2" }, { memberId: "KID", lastReadAt: "t3" }]));
  const people = [{ memberId: "A" }, { memberId: "B", notificationPrefs: { categories: { chat: { inApp: false } } } }, { memberId: "KID" }];
  col("members").find.mockImplementation((f: { memberId: { $in: string[] } }) => arr(people.filter((p) => f.memberId.$in.includes(p.memberId))));
  col("member_notifications").updateOne.mockResolvedValue({ upsertedCount: 1 });
});

describe("chat alerts", () => {
  it("alerts the others in the chat without any message content, one per chat until it's opened", async () => {
    locked.ids = new Set(["KID"]);
    await notifyChatMessage(db, { groupId: "g1", senderId: "ME" });
    const calls = col("member_notifications").updateOne.mock.calls;
    expect(calls.map((c) => c[0].memberId)).toEqual(["A"]); // B switched chat off; KID has no guardian in the chat so was never asked for
    expect(calls[0][0].dedupeKey).toBe("chat:g1:t1");
    const doc = calls[0][1].$setOnInsert;
    expect(doc).toMatchObject({ title: "New chat message", message: "Home HC · U12", source: "chat", category: "chat", refs: ["chat:g1"] });
  });
  it("asks only for people who aren't muted, aren't the sender and are active", async () => {
    await notifyChatMessage(db, { groupId: "g1", senderId: "ME" });
    expect(col("chat_members").find.mock.calls[0][0]).toMatchObject({ memberId: { $ne: "ME" }, muted: { $ne: true } });
  });
  it("pushes only when the person chose push and it's configured, and only for a new alert", async () => {
    col("members").find.mockReturnValue(arr([{ memberId: "A", notificationPrefs: pushOn }]));
    await notifyChatMessage(db, { groupId: "g1", senderId: "ME" });
    expect(push.send).not.toHaveBeenCalled();
    push.on = true;
    await notifyChatMessage(db, { groupId: "g1", senderId: "ME" });
    expect(push.send).toHaveBeenCalledTimes(1);
    col("member_notifications").updateOne.mockResolvedValue({ upsertedCount: 0 });
    await notifyChatMessage(db, { groupId: "g1", senderId: "ME" });
    expect(push.send).toHaveBeenCalledTimes(1);
  });
  it("tells a chat's administrators about a report without saying what was reported", async () => {
    col("chat_members").find.mockReturnValue(arr([{ memberId: "A" }]));
    col("members").find.mockReturnValue(arr([{ memberId: "A" }]));
    await notifyChatReport(db, { groupId: "g1", reportId: "r1" });
    const doc = col("member_notifications").updateOne.mock.calls[0][1].$setOnInsert;
    expect(doc.link).toBe("/admin/chat/reports");
    expect(doc.message).not.toMatch(/reason|text/i);
  });
});
