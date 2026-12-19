// lib/teamEntryReminders.ts — reminds clubs that entries are about to close. For each open entry window closing in 7 or
// 1 days, every club in the association with no live entry (submitted, approved or waitlisted) is told once per reminder.
import type { Db } from "mongodb";
import { notifyClub, CLUB_NOTICES_COL } from "@/lib/finance/clubNotices";
import { WINDOWS, ENTRIES } from "@/lib/teamEntries";

type Doc = Record<string, unknown>;
export const REMIND_DAYS = [7, 1] as const;
const DAY = 86_400_000;

/** Days from `now` (as a calendar day, Brisbane-agnostic UTC date) to the closing date, or null. */
export function daysToClose(w: Doc, now: Date): number | null {
  if (w.status !== "open" || typeof w.closesAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(w.closesAt)) return null;
  const today = Date.parse(now.toISOString().slice(0, 10));
  return Math.round((Date.parse(w.closesAt) - today) / DAY);
}

export async function sendEntryReminders(db: Db, now = new Date(), dryRun = false): Promise<{ windows: number; clubs: number; sent: number }> {
  const out = { windows: 0, clubs: 0, sent: 0 };
  const windows = (await db.collection(WINDOWS).find({ status: "open" }).limit(500).toArray()) as Doc[];
  for (const w of windows) {
    const d = daysToClose(w, now);
    if (d === null || !(REMIND_DAYS as readonly number[]).includes(d)) continue;
    const scId = String(w.seasonCompetitionId);
    const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: scId }, { projection: { name: 1, owningAssociationId: 1 } })) as Doc | null;
    const assoc = String(w.associationId ?? sc?.owningAssociationId ?? "");
    if (!assoc) continue;
    out.windows++;
    const clubs = (await db.collection("clubs").find({ $or: [{ parentAssociationId: assoc }, { associationId: assoc }, { parentAssocId: assoc }], status: { $ne: "inactive" } }, { projection: { id: 1, clubId: 1 } }).limit(1000).toArray()) as Doc[];
    const entered = new Set(((await db.collection(ENTRIES).find({ seasonCompetitionId: scId, status: { $in: ["submitted", "approved", "waitlisted"] } }, { projection: { clubId: 1 } }).toArray()) as Doc[]).map((e) => String(e.clubId)));
    for (const c of clubs) {
      const clubId = String(c.id ?? c.clubId ?? "");
      if (!clubId || entered.has(clubId)) continue;
      out.clubs++;
      const refId = `entry-remind-${scId}-${d}`;
      if (await db.collection(CLUB_NOTICES_COL).findOne({ clubId, refId })) continue;
      if (dryRun) continue;
      const name = String(sc?.name ?? "the competition");
      await notifyClub(db, clubId, {
        kind: "entry-reminder", refId, now,
        title: d === 1 ? `Last day to enter teams in ${name}` : `Entries for ${name} close in ${d} days`,
        message: `Entries close on ${String(w.closesAt)}. Your club has not entered a team yet. Enter teams from Team entries before the closing date.`,
        link: "/admin/team-entries",
      });
      out.sent++;
    }
  }
  return out;
}
