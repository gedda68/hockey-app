// Who may review reported chat messages: the group's own administrators, and (for team and club chats) people who run
// that club or association. Private chats and your own groups are reviewed by their administrators only.

import type { Db } from "mongodb";
import type { NextResponse } from "next/server";
import { assertScopeMatch, type SessionLike } from "@/lib/auth/scopeGuard";
import { CHAT_MEMBERS } from "@/lib/chat/groups";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const OVERSIGHT_ROLES = new Set(["super-admin", "association-admin", "club-admin"]);

/** Which of these groups can this person review reports for? */
export async function reviewableGroups(db: Db, session: SessionLike, me: string | null, groups: Doc[]): Promise<Set<string>> {
  const ok = new Set<string>();
  if (me) {
    const mine = await db.collection(CHAT_MEMBERS).find({ memberId: me, role: "moderator", status: { $nin: ["invited", "removed"] }, groupId: { $in: groups.map((g) => String(g.groupId)) } }, { projection: { groupId: 1 } }).toArray();
    for (const m of mine) ok.add(String(m.groupId));
  }
  if (OVERSIGHT_ROLES.has(session.role)) {
    const seen = new Map<string, boolean>();
    for (const g of groups) {
      const clubId = String(g.clubId ?? "");
      const assocId = String(g.associationId ?? "");
      if (!["team", "club", "committee", "association"].includes(String(g.kind)) || (!clubId && !assocId)) continue;
      if (session.role === "super-admin") { ok.add(String(g.groupId)); continue; }
      const type = clubId ? "club" : "association";
      const id = clubId || assocId;
      const key = `${type}:${id}`;
      if (!seen.has(key)) seen.set(key, (await assertScopeMatch(session, type, id)) === null);
      if (seen.get(key)) ok.add(String(g.groupId));
    }
  }
  return ok;
}
export type { NextResponse };
