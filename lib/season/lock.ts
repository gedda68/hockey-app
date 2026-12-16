// lib/season/lock.ts — the optional year-end lock. Each club or association decides for itself whether to close a season, when,
// and which parts (registrations, results, fees). Nothing is locked unless someone sets it up. Reopening needs a reason and is logged.
// The decision logic is pure; the DB helpers at the bottom read the lock for the routes that guard writes.

import { z } from "zod";
import type { Db } from "mongodb";
import { NextResponse } from "next/server";

export const AREAS = ["registrations", "results", "fees"] as const;
export type LockArea = (typeof AREAS)[number];
export const AREA_LABELS: Record<LockArea, string> = { registrations: "Registrations", results: "Results", fees: "Fee changes" };
export const SEASON_LOCKS = "season_locks";

export interface LockEvent { at: string; by: string; action: "set" | "lock" | "reopen"; reason?: string }
export interface SeasonLock {
  lockId: string;
  scopeType: "club" | "association";
  scopeId: string;
  /** Other ids the same club goes by (its slug), so a check by either finds the lock. */
  aliases?: string[];
  season: string;
  areas: LockArea[];
  state: "open" | "locked";
  /** Close automatically from this date (inclusive), in Brisbane time. Cleared when reopened. */
  closeOn?: string | null;
  note?: string;
  lockedAt?: string;
  history?: LockEvent[];
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date");
export const LockSettings = z.object({
  season: z.string().trim().regex(/^\d{4}$/, "Season is a year, like 2026"),
  areas: z.array(z.enum(AREAS)).min(1, "Pick at least one thing to close"),
  closeOn: day.nullable().optional(),
  note: z.string().trim().max(300).optional(),
});

/** Is this part of the season closed today? Locked by hand, or the chosen close-out date has arrived. */
export function isLocked(lock: Pick<SeasonLock, "areas" | "state" | "closeOn"> | null | undefined, area: LockArea, today: string): boolean {
  if (!lock || !lock.areas.includes(area)) return false;
  return lock.state === "locked" || (!!lock.closeOn && today >= lock.closeOn);
}

/** The state to show an administrator: open, closing on a date, or closed (and why). */
export function lockStatus(lock: Pick<SeasonLock, "state" | "closeOn"> | null | undefined, today: string): "open" | "scheduled" | "closed" {
  if (!lock) return "open";
  if (lock.state === "locked" || (lock.closeOn && today >= lock.closeOn)) return "closed";
  return lock.closeOn ? "scheduled" : "open";
}

export const brisbaneToday = (now = new Date()) => new Date(now.getTime() + 10 * 3600_000).toISOString().slice(0, 10);

/** What the person sees when a write is refused. */
export function lockedMessage(orgName: string, area: LockArea, season: string): string {
  return `${orgName} has closed ${AREA_LABELS[area].toLowerCase()} for the ${season} season. Ask an administrator to reopen it if this needs to change.`;
}

export interface Org { type: "club" | "association"; id: string; name?: string }

/** The first closed lock covering this part of the season for any of these organisations (a club and the association above it, say). */
export async function findLock(db: Db, orgs: Org[], season: string | number, area: LockArea, now = new Date()): Promise<{ org: Org; lock: SeasonLock } | null> {
  const s = String(season).trim();
  const list = orgs.filter((o) => o.id);
  if (!s || !list.length) return null;
  const docs = (await db.collection(SEASON_LOCKS).find({ season: s, $or: list.flatMap((o) => [{ scopeType: o.type, scopeId: o.id }, { scopeType: o.type, aliases: o.id }]) }).limit(10).toArray()) as unknown as SeasonLock[];
  const today = brisbaneToday(now);
  for (const lock of docs) if (isLocked(lock, area, today)) return { org: list.find((o) => o.type === lock.scopeType && (o.id === lock.scopeId || lock.aliases?.includes(o.id))) ?? { type: lock.scopeType, id: lock.scopeId }, lock };
  return null;
}

/** A 423 response when the season is closed for this area, otherwise null. Call before writing. Never throws: a failure to look means "not locked". */
export async function seasonLockedResponse(db: Db, orgs: Org[], season: string | number | undefined | null, area: LockArea): Promise<NextResponse | null> {
  if (season === undefined || season === null || String(season).trim() === "") return null;
  try {
    const hit = await findLock(db, orgs, season, area);
    if (!hit) return null;
    return NextResponse.json({ error: lockedMessage(hit.org.name || hit.org.id, area, String(season)), code: "season_locked", area, season: String(season) }, { status: 423 });
  } catch (e) {
    console.error("season lock check failed:", e);
    return null;
  }
}
