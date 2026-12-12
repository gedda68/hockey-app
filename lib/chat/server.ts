// Shared pieces of the chat API: who is asking, what they may see, and how a stored message becomes what they read.

import type { Db } from "mongodb";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { openMessage } from "@/lib/chat/crypto";
import { CHAT_GROUPS, CHAT_MEMBERS } from "@/lib/chat/groups";
import { guardianIdsFor } from "@/lib/access/guardians";
import { needsGuardian, senderLabel } from "@/lib/chat/rules";
import { stickerById } from "@/lib/chat/stickers";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function chatMemberId(): Promise<string | null> {
  const s = await getSession();
  return s?.memberId ? String(s.memberId) : null;
}
export const noAuth = () => NextResponse.json({ error: "Member session required" }, { status: 401 });

/**
 * Chats an under-16 is in but can't use because none of their parents or guardians is in the chat. Empty for everyone else.
 */
export async function lockedGroupIds(db: Db, memberId: string, groupIds: string[]): Promise<Set<string>> {
  if (!groupIds.length) return new Set();
  const me = (await db.collection("members").findOne({ memberId }, { projection: { memberId: 1, personalInfo: 1, family: 1 } })) as Doc | null;
  if (!needsGuardian(me?.personalInfo?.dateOfBirth)) return new Set();
  const guardians = await guardianIdsFor(db, me);
  const covered = guardians.length
    ? new Set((await db.collection(CHAT_MEMBERS).find({ groupId: { $in: groupIds }, memberId: { $in: guardians }, status: { $nin: ["invited", "removed"] } }, { projection: { groupId: 1 } }).toArray()).map((r) => String(r.groupId)))
    : new Set<string>();
  return new Set(groupIds.filter((id) => !covered.has(id)));
}

/** The person's place in this group, or null when they aren't in it (the answer for anyone guessing a group id), or when an under-16 has no parent or guardian in it. */
export async function membershipOf(db: Db, groupId: string, memberId: string, opts: { allowLocked?: boolean } = {}) {
  const m = (await db.collection(CHAT_MEMBERS).findOne({ groupId, memberId, status: { $nin: ["invited", "removed"] } })) as Doc | null;
  if (!m) return null;
  const g = (await db.collection(CHAT_GROUPS).findOne({ groupId })) as Doc | null;
  if (!g) return null;
  if (!opts.allowLocked && (await lockedGroupIds(db, memberId, [groupId])).has(groupId)) return null;
  return { member: m, group: g };
}

/** Display name for a person in chat: under-18s by first name and last initial. */
export const chatName = (p: Doc | null | undefined, minor: boolean) => senderLabel(p?.personalInfo?.firstName, p?.personalInfo?.lastName, minor);

export type ChatMessageView = {
  messageId: string;
  senderId: string;
  senderName: string;
  mine: boolean;
  text: string;
  sticker: { id: string; glyph: string; label: string } | null;
  imageId: string | null;
  replyTo: string | null;
  reactions: { emoji: string; count: number; mine: boolean }[];
  createdAt: string;
  deleted: boolean;
};

export function viewMessage(row: Doc, groupId: string, me: string): ChatMessageView {
  const deleted = Boolean(row.deletedAt);
  const sealed = !deleted && row.sealed ? openMessage(String(row.sealed), groupId, String(row.messageId)) : null;
  const reactions = Object.entries((row.reactions ?? {}) as Record<string, string[]>).map(([emoji, ids]) => ({ emoji, count: ids.length, mine: ids.includes(me) }));
  return {
    messageId: String(row.messageId),
    senderId: String(row.senderId),
    senderName: deleted ? "" : sealed?.n ?? "Member",
    mine: String(row.senderId) === me,
    text: deleted ? "" : sealed?.t ?? "",
    sticker: sealed?.s ? stickerById(sealed.s) : null,
    imageId: sealed?.i ?? null,
    replyTo: row.replyTo ? String(row.replyTo) : null,
    reactions,
    createdAt: String(row.createdAt),
    deleted,
  };
}
