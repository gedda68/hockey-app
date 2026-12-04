// lib/rsvp/lineup.ts
// Squad answers shown where the coach picks the match-day lineup. The database lookup is thin; the rest is pure.

import type { Db } from "mongodb";
import type { RsvpAnswer } from "@/lib/rsvp/logic";
import type { LineupRsvp } from "@/lib/rsvp/lineupLogic";
import { INVITES, REQUESTS } from "@/lib/rsvp/access";

export type { LineupRsvp } from "@/lib/rsvp/lineupLogic";
export { countAnswers, inNotYetSelected, pickedButOut, type LineupCounts } from "@/lib/rsvp/lineupLogic";

/** The latest "can you play?" request for this team and match (by fixture, else by team and match day), with each player's answer. */
export async function rsvpForFixture(db: Db, q: { fixtureId: string; teamId: string; matchDay: string | null }): Promise<LineupRsvp | null> {
  const or: Record<string, unknown>[] = [{ fixtureId: q.fixtureId }];
  if (q.matchDay) or.push({ matchDate: q.matchDay });
  const req = await db.collection(REQUESTS).find({ teamId: q.teamId, $or: or }, { projection: { requestId: 1 } }).sort({ createdAt: -1 }).limit(1).next();
  if (!req) return null;
  const invites = await db.collection(INVITES).find({ requestId: req.requestId }, { projection: { playerId: 1, response: 1, note: 1 } }).limit(500).toArray();
  const answers: LineupRsvp["answers"] = {};
  for (const i of invites) answers[String(i.playerId)] = { answer: (i.response as RsvpAnswer) ?? null, ...(i.note ? { note: String(i.note) } : {}) };
  return { requestId: String(req.requestId), answers };
}
