// Alerts for chat: a new message in a chat you're in, and a reported message waiting for you to review.
//
// The alert never carries the message: chat is stored encrypted, and a lock screen is public. It says which chat.
// One unread alert per chat: another message doesn't add a second until you've opened the chat. Muted chats, people
// whose notification preferences switch chat off, and under-16s locked out of a chat (no guardian in it) get nothing.
// Push is a second channel the person chooses in Notification preferences (off by default).

import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { allows, mergePrefs, type NotificationPrefs } from "@/lib/notifications/prefs";
import { pushConfigured, sendNotificationPush } from "@/lib/notifications/senders/push";
import { CHAT_GROUPS, CHAT_MEMBERS } from "@/lib/chat/groups";
import { lockedGroupIds } from "@/lib/chat/server";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const TTL_MS = 7 * 86_400_000;
const MAX_PEOPLE = 200;

type Alert = { title: string; message: string; link: string; dedupeKey: string; ref: string };

async function deliver(db: Db, memberIds: string[], build: (m: Doc) => Alert): Promise<number> {
  if (!memberIds.length) return 0;
  const people = (await db.collection("members").find({ memberId: { $in: memberIds } }, { projection: { memberId: 1, notificationPrefs: 1 } }).limit(MAX_PEOPLE).toArray()) as Doc[];
  const now = new Date();
  let sent = 0;
  for (const m of people) {
    const prefs = mergePrefs(m.notificationPrefs as Partial<NotificationPrefs> | undefined);
    const probe = { level: "personal", category: "chat" } as const;
    const wantsApp = allows(prefs, probe, "inApp");
    const wantsPush = allows(prefs, probe, "push") && pushConfigured();
    if (!wantsApp && !wantsPush) continue;
    const a = build(m);
    let fresh = false;
    if (wantsApp) {
      const r = await db.collection("member_notifications").updateOne(
        { memberId: String(m.memberId), dedupeKey: a.dedupeKey },
        { $setOnInsert: { notificationId: `notif-${randomUUID()}`, memberId: String(m.memberId), source: "chat", dedupeKey: a.dedupeKey, type: "chat", level: "personal", category: "chat", title: a.title, message: a.message, link: a.link, refs: [a.ref], clubId: "", clubName: "", eventAt: now.toISOString(), createdAt: now.toISOString(), expiresAt: new Date(now.getTime() + TTL_MS).toISOString(), readAt: null, dismissedAt: null } },
        { upsert: true },
      );
      fresh = r.upsertedCount > 0;
    }
    if (wantsPush && (fresh || !wantsApp)) {
      await sendNotificationPush({ title: a.title, message: a.message, category: "chat", link: a.link, dedupeKey: a.dedupeKey } as never, { memberId: String(m.memberId) } as never, db).catch(() => undefined);
    }
    if (fresh || wantsPush) sent++;
  }
  return sent;
}

/** Tells the other people in a chat there's something new, without saying what. */
export async function notifyChatMessage(db: Db, input: { groupId: string; senderId: string }): Promise<number> {
  const group = (await db.collection(CHAT_GROUPS).findOne({ groupId: input.groupId })) as Doc | null;
  if (!group) return 0;
  const rows = (await db.collection(CHAT_MEMBERS).find({ groupId: input.groupId, memberId: { $ne: input.senderId }, muted: { $ne: true }, status: { $nin: ["invited", "removed"] } }, { projection: { memberId: 1, lastReadAt: 1, dmName: 1 } }).limit(MAX_PEOPLE).toArray()) as Doc[];
  const byId = new Map(rows.map((r) => [String(r.memberId), r]));
  const ids: string[] = [];
  for (const r of rows) if (!(await lockedGroupIds(db, String(r.memberId), [input.groupId])).has(input.groupId)) ids.push(String(r.memberId));
  return deliver(db, ids, (m) => {
    const row = byId.get(String(m.memberId))!;
    return {
      title: "New chat message",
      message: String(group.kind === "direct" ? row.dmName || "Private chat" : group.name || "Chat"),
      link: "/admin/chat",
      dedupeKey: `chat:${input.groupId}:${String(row.lastReadAt ?? "")}`,
      ref: `chat:${input.groupId}`,
    };
  });
}

/** Tells a chat's administrators a message was reported (not who reported it, and not what it says). */
export async function notifyChatReport(db: Db, input: { groupId: string; reportId: string }): Promise<number> {
  const group = (await db.collection(CHAT_GROUPS).findOne({ groupId: input.groupId })) as Doc | null;
  if (!group) return 0;
  const admins = (await db.collection(CHAT_MEMBERS).find({ groupId: input.groupId, role: "moderator", status: { $nin: ["invited", "removed"] } }, { projection: { memberId: 1 } }).limit(50).toArray()) as Doc[];
  return deliver(db, admins.map((a) => String(a.memberId)), () => ({
    title: "A chat message was reported",
    message: `${String(group.name || "Chat")}: open Reported messages to review it.`,
    link: "/admin/chat/reports",
    dedupeKey: `chat-report:${input.reportId}`,
    ref: `chat-report:${input.groupId}`,
  }));
}
