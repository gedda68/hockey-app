// lib/officiating/openMatches.ts — matches still short of officials, and whether a given official could take one.
// An official can put their hand up ("I can do this"); the coordinator sees the interest and makes the allocation.
import type { Db } from "mongodb";
import { hasLapsed } from "@/lib/officiating/acceptDeadline";
import { evaluateFixtureUmpireAssignments } from "@/lib/officiating/umpireCoiAndAvailability";

type Doc = Record<string, unknown>;
export const INTEREST_COL = "umpire_interest";
export const DEFAULT_UMPIRES_PER_MATCH = 2;

/** Slots that still count: not declined and not standby. */
export function filledSlots(umpires: unknown, scheduledStart?: string | null, now: Date = new Date()): number {
  if (!Array.isArray(umpires)) return 0;
  return umpires.filter((u) => u && typeof u === "object" && (u as Doc).allocationStatus !== "declined" && (u as Doc).isStandby !== true && String((u as Doc).umpireId ?? "").trim()
    && !hasLapsed(u as { allocationStatus?: string; dateAllocated?: string | null }, scheduledStart, now)).length;
}

/** A slot that nobody answered by the deadline counts as open again. */
export function openSlots(umpires: unknown, perMatch: number = DEFAULT_UMPIRES_PER_MATCH, scheduledStart?: string | null, now: Date = new Date()): number {
  return Math.max(0, perMatch - filledSlots(umpires, scheduledStart, now));
}

/** Whether this person is already on the match in any capacity. */
export function alreadyOn(umpires: unknown, ids: Set<string>): boolean {
  return Array.isArray(umpires) && umpires.some((u) => u && typeof u === "object" && ids.has(String((u as Doc).umpireId ?? "")));
}

export interface OpenMatch {
  fixtureId: string; seasonCompetitionId: string; owningAssociationId: string; scheduledStart: string | null;
  venueName: string | null; round?: number; open: number; canDo: boolean; reasons: string[]; interested: boolean;
}

/**
 * Upcoming matches in the associations this person is registered with that still need officials, each marked with
 * whether they could take it (own club, family on a team, double-booking, unavailability and the time rules all apply).
 */
export async function openMatchesFor(db: Db, input: { memberId: string; ids: Set<string>; associationIds: string[]; now?: Date; days?: number }): Promise<OpenMatch[]> {
  const now = input.now ?? new Date();
  if (!input.associationIds.length) return [];
  const fixtures = (await db.collection("league_fixtures").find({
    owningAssociationId: { $in: input.associationIds },
    scheduledStart: { $gte: now.toISOString(), $lte: new Date(now.getTime() + (input.days ?? 45) * 86400000).toISOString() },
    status: { $nin: ["cancelled", "completed"] },
  }, { projection: { fixtureId: 1, seasonCompetitionId: 1, owningAssociationId: 1, scheduledStart: 1, venueName: 1, round: 1, umpires: 1, homeTeamId: 1, awayTeamId: 1 } }).sort({ scheduledStart: 1 }).limit(300).toArray()) as Doc[];

  const rulesByAssoc = new Map<string, number>();
  const mine = (await db.collection(INTEREST_COL).find({ umpireId: input.memberId, withdrawnAt: null }).limit(500).toArray()) as Doc[];
  const interested = new Set(mine.map((i) => String(i.fixtureId)));

  const out: OpenMatch[] = [];
  for (const f of fixtures) {
    const aid = String(f.owningAssociationId ?? "");
    if (!rulesByAssoc.has(aid)) {
      const r = (await db.collection("association_official_rules").findOne({ associationId: aid })) as Doc | null;
      const n = Number(r?.umpiresPerMatch);
      rulesByAssoc.set(aid, Number.isInteger(n) && n >= 1 && n <= 6 ? n : DEFAULT_UMPIRES_PER_MATCH);
    }
    const open = openSlots(f.umpires, rulesByAssoc.get(aid), (f.scheduledStart as string) ?? null, now);
    if (open === 0 || alreadyOn(f.umpires, input.ids)) continue;
    if (out.length >= 50) break;
    const check = await evaluateFixtureUmpireAssignments(db, {
      associationId: aid, homeTeamId: String(f.homeTeamId ?? ""), awayTeamId: String(f.awayTeamId ?? ""),
      proposedUmpires: [{ umpireType: "Match Umpire", umpireId: input.memberId }], scheduledStart: (f.scheduledStart as string) ?? null,
      fixtureId: String(f.fixtureId), seasonCompetitionId: String(f.seasonCompetitionId ?? ""), now,
    }).catch(() => ({ slots: [] }));
    const slot = check.slots[0];
    const reasons = (slot?.blockingIssues ?? []).map((i) => i.message);
    out.push({
      fixtureId: String(f.fixtureId), seasonCompetitionId: String(f.seasonCompetitionId ?? ""), owningAssociationId: aid,
      scheduledStart: (f.scheduledStart as string) ?? null, venueName: (f.venueName as string) ?? null,
      round: typeof f.round === "number" ? f.round : undefined, open, canDo: reasons.length === 0, reasons, interested: interested.has(String(f.fixtureId)),
    });
  }
  return out;
}

/** Everyone who has put their hand up for a match, newest first, for the coordinator. */
export async function interestForFixture(db: Db, fixtureId: string): Promise<{ umpireId: string; name: string | null; createdAt: string }[]> {
  const rows = (await db.collection(INTEREST_COL).find({ fixtureId, withdrawnAt: null }).sort({ createdAt: -1 }).limit(100).toArray()) as Doc[];
  const out = [];
  for (const r of rows) {
    const reg = (await db.collection("association_official_register").findOne({ $or: [{ memberId: r.umpireId }, { umpireNumber: r.umpireId }] }, { projection: { name: 1, displayName: 1, firstName: 1, lastName: 1 } })) as Doc | null;
    const name = (reg?.displayName ?? reg?.name ?? [reg?.firstName, reg?.lastName].filter(Boolean).join(" ")) as string;
    out.push({ umpireId: String(r.umpireId), name: name || null, createdAt: String(r.createdAt ?? "") });
  }
  return out;
}
