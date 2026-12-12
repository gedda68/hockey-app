// In-app (bell) alerts for live scores: a goal in a match of a team the member follows, and full time.
// Stored straight into the member's inbox (member_notifications), once per member per goal, honouring their
// notification preferences. Short-lived: a goal alert is stale after a day.

import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { allows, mergePrefs, type NotificationPrefs } from "@/lib/notifications/prefs";
import type { Candidate } from "@/lib/notifications/candidates";
import { FOLLOWS_COLLECTION, wants } from "@/lib/follows/follows";

export const LIVE_IN_APP_TTL_MS = 24 * 3600_000;
const MAX_FOLLOWERS = 5000;

/** The inbox entry for one live event. `key` is unique per goal / full time, so it is never added twice. */
export function liveCandidate(i: { key: string; title: string; message: string; link: string; nowMs: number }): Candidate {
  return {
    dedupeKey: `live:${i.key}`,
    level: "personal",
    category: "matches",
    type: "live-score",
    title: i.title,
    message: i.message,
    link: i.link,
    eventAt: new Date(i.nowMs).toISOString(),
    expiresAt: new Date(i.nowMs + LIVE_IN_APP_TTL_MS).toISOString(),
  };
}

/**
 * Who hears about it: members following any of `refs` (the match, either team or club, the competition, the
 * association, the tournament, a scorer) with the right setting on, plus the older "followed teams" list.
 * Anyone who switched in-app live scores off, or whose notification preferences block match alerts, is skipped.
 */
export async function storeLiveInApp(db: Db, input: { refs: string[]; what: "goal" | "fulltime"; candidate: Candidate }): Promise<number> {
  const refs = [...new Set(input.refs)];
  if (refs.length === 0) return 0;
  const pairs = refs.map((r) => ({ kind: r.slice(0, r.indexOf(":")), targetId: r.slice(r.indexOf(":") + 1) }));
  const teamIds = pairs.filter((p) => p.kind === "team").map((p) => p.targetId);

  const follows = (await db.collection(FOLLOWS_COLLECTION).find({ $or: pairs }, { projection: { memberId: 1, goals: 1, results: 1 } }).limit(MAX_FOLLOWERS).toArray()) as unknown as { memberId: string; goals: boolean; results: boolean }[];
  const ids = new Set(follows.filter((f) => wants(f, input.what)).map((f) => String(f.memberId)));

  const legacy = teamIds.length ? await db.collection("members").find({ "fanPreferences.followedTeamIds": { $in: teamIds } }, { projection: { memberId: 1 } }).limit(MAX_FOLLOWERS).toArray() : [];
  for (const m of legacy) if (m.memberId) ids.add(String(m.memberId));
  if (ids.size === 0) return 0;

  const people = await db.collection("members").find({ memberId: { $in: [...ids] }, "fanPreferences.notifyLiveScoresInApp": { $ne: false } }, { projection: { memberId: 1, notificationPrefs: 1 } }).limit(MAX_FOLLOWERS).toArray();

  const c = input.candidate;
  const nowIso = new Date().toISOString();
  const ops = people
    .filter((m) => m.memberId && allows(mergePrefs(m.notificationPrefs as Partial<NotificationPrefs> | undefined), c))
    .map((m) => ({
      updateOne: {
        filter: { memberId: String(m.memberId), dedupeKey: c.dedupeKey },
        update: {
          $setOnInsert: {
            notificationId: `notif-${randomUUID()}`, memberId: String(m.memberId), source: "live", dedupeKey: c.dedupeKey, type: c.type, level: c.level, category: c.category,
            title: c.title, message: c.message, link: c.link, refs, clubId: "", clubName: "", eventAt: c.eventAt, createdAt: nowIso, expiresAt: c.expiresAt, readAt: null, dismissedAt: null,
          },
        },
        upsert: true,
      },
    }));
  if (ops.length === 0) return 0;
  const r = await db.collection("member_notifications").bulkWrite(ops, { ordered: false });
  return r.upsertedCount;
}
