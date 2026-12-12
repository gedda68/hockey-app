// The rules of chat, in one place and free of the database so they can be tested.
//
//  - Under-18s may only be in team chats that have an adult coach or manager on the team's staff, and they are shown by
//    first name and last initial. They have no private chats (those come later and will be adults only).
//  - A parent or guardian is added, read and write, to the chats their child is in.
//  - Club-wide chats are adults only.
//  - Coaches and managers moderate the team chat; they and association administrators can remove messages.

import { z } from "zod";
import { EMOJI_SET, MAX_MESSAGE_CHARS, MAX_REACTION_EMOJI, QUICK_REACTIONS, stickerById } from "@/lib/chat/stickers";

export type ChatRole = "member" | "guardian" | "moderator";
export const RETENTION_DAYS = 365;
/** More than this many messages from one person in one group within a minute is refused. */
export const RATE_PER_MINUTE = 20;

export function canPost(i: { isMinor: boolean; groupHasStaff: boolean }): boolean {
  return !i.isMinor || i.groupHasStaff;
}

export const canModerate = (role: ChatRole | string | undefined) => role === "moderator";

/** Adults by full name; under-18s by first name and last initial. */
export function senderLabel(first: unknown, last: unknown, isMinor: boolean): string {
  const f = String(first ?? "").trim() || "Member";
  const l = String(last ?? "").trim();
  if (!l) return f;
  return isMinor ? `${f} ${l[0].toUpperCase()}.` : `${f} ${l}`;
}

export const MessageBody = z
  .object({
    text: z.string().max(MAX_MESSAGE_CHARS).optional(),
    stickerId: z.string().trim().max(40).optional(),
    replyTo: z.string().trim().max(80).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const text = (v.text ?? "").trim();
    if (!text && !v.stickerId) ctx.addIssue({ code: "custom", message: "Write something or pick a sticker" });
    if (v.stickerId && !stickerById(v.stickerId)) ctx.addIssue({ code: "custom", path: ["stickerId"], message: "Unknown sticker" });
  });

const ALLOWED_EMOJI = new Set<string>([...QUICK_REACTIONS, ...EMOJI_SET]);
export const isAllowedEmoji = (e: string) => ALLOWED_EMOJI.has(e);

export const PatchBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("react"), emoji: z.string().min(1).max(16) }).strict(),
  z.object({ action: z.literal("delete") }).strict(),
  z.object({ action: z.literal("report"), reason: z.string().trim().max(200).optional() }).strict(),
]);

/** Adds or removes this person's reaction. A person can use at most MAX_REACTION_EMOJI different emoji on a message. */
export function toggleReaction(reactions: Record<string, string[]> | undefined, emoji: string, memberId: string): Record<string, string[]> {
  const next: Record<string, string[]> = {};
  for (const [e, ids] of Object.entries(reactions ?? {})) next[e] = [...ids];
  const has = next[emoji]?.includes(memberId);
  if (has) {
    next[emoji] = next[emoji].filter((id) => id !== memberId);
    if (next[emoji].length === 0) delete next[emoji];
    return next;
  }
  const mine = Object.values(next).filter((ids) => ids.includes(memberId)).length;
  if (mine >= MAX_REACTION_EMOJI) return next;
  next[emoji] = [...(next[emoji] ?? []), memberId];
  return next;
}
