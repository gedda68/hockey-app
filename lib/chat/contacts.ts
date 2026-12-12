// Who you can start a private chat with or add to a group: only people who are already in a chat with you. There is no
// search of the whole membership, so people can't be found or approached by strangers. People under 16 never appear.

import type { Db } from "mongodb";
import { CHAT_MEMBERS } from "@/lib/chat/groups";
import { canUsePrivateChat, senderLabel } from "@/lib/chat/rules";
import { isMinor } from "@/lib/access/guardians";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const nameOf = (p: Doc | null | undefined, adultFull: boolean) => senderLabel(p?.personalInfo?.firstName, p?.personalInfo?.lastName, adultFull ? isMinor(p?.personalInfo?.dateOfBirth) : true);

/** Everyone who shares an active chat with this person (not themselves). */
export async function contactIds(db: Db, me: string): Promise<Set<string>> {
  const mine = await db.collection(CHAT_MEMBERS).find({ memberId: me, status: { $nin: ["invited", "removed"] } }, { projection: { groupId: 1 } }).limit(200).toArray();
  const others = await db.collection(CHAT_MEMBERS).find({ groupId: { $in: mine.map((m) => String(m.groupId)) }, memberId: { $ne: me }, status: { $nin: ["invited", "removed"] } }, { projection: { memberId: 1 } }).limit(3000).toArray();
  return new Set(others.map((o) => String(o.memberId)));
}

/** People this person could message or add: shared a chat, 16 or over. */
export async function contactList(db: Db, me: string, q = ""): Promise<{ memberId: string; name: string }[]> {
  const ids = [...(await contactIds(db, me))];
  if (!ids.length) return [];
  const people = await db.collection("members").find({ memberId: { $in: ids.slice(0, 1000) } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray();
  const needle = q.trim().toLowerCase();
  return people
    .filter((p) => canUsePrivateChat(p.personalInfo?.dateOfBirth))
    .map((p) => ({ memberId: String(p.memberId), name: nameOf(p, true) }))
    .filter((p) => !needle || p.name.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 100);
}
