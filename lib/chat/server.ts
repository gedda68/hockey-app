// Shared pieces of the chat API: who is asking, what they may see, and how a stored message becomes what they read.

import type { Db } from "mongodb";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { openMessage } from "@/lib/chat/crypto";
import { CHAT_GROUPS, CHAT_MEMBERS } from "@/lib/chat/groups";
import { senderLabel } from "@/lib/chat/rules";
import { stickerById } from "@/lib/chat/stickers";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function chatMemberId(): Promise<string | null> {
  const s = await getSession();
  return s?.memberId ? String(s.memberId) : null;
}
export const noAuth = () => NextResponse.json({ error: "Member session required" }, { status: 401 });

/** The person's place in this group, or null when they aren't in it (the answer for anyone guessing a group id). */
export async function membershipOf(db: Db, groupId: string, memberId: string) {
  const m = (await db.collection(CHAT_MEMBERS).findOne({ groupId, memberId, status: { $nin: ["invited", "removed"] } })) as Doc | null;
  if (!m) return null;
  const g = (await db.collection(CHAT_GROUPS).findOne({ groupId })) as Doc | null;
  return g ? { member: m, group: g } : null;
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
    replyTo: row.replyTo ? String(row.replyTo) : null,
    reactions,
    createdAt: String(row.createdAt),
    deleted,
  };
}
