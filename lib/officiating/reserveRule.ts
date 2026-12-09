// lib/officiating/reserveRule.ts — two umpires per match, and an optional third: the reserve umpire. An association can
// make the reserve required for tournaments and for finals.
import type { OfficialRules } from "@/lib/officiating/officialRules";

type Doc = Record<string, unknown>;
export const FIELD_UMPIRES = 2;

/** A finals match, from the fixture's match level, stage or round name. */
export function isFinalsFixture(f: Doc): boolean {
  return [f.matchLevel, f.stage, f.roundType, f.roundName, f.round].some((v) => typeof v === "string" && /final/i.test(v));
}

export function reserveRequired(rules: Pick<OfficialRules, "reserveRequiredTournament" | "reserveRequiredFinals">, o: { tournament: boolean; finals: boolean }): boolean {
  return (o.tournament && rules.reserveRequiredTournament) || (o.finals && rules.reserveRequiredFinals);
}

/** A reserve is on the match when someone is a standby who has not declined. */
export function hasReserve(umpires: unknown): boolean {
  return Array.isArray(umpires) && umpires.some((u) => u && typeof u === "object" && (u as Doc).isStandby === true && (u as Doc).allocationStatus !== "declined" && String((u as Doc).umpireId ?? "").trim());
}

import type { Db } from "mongodb";
import { DEFAULT_RULES, isTournamentCompetition } from "@/lib/officiating/officialRules";

/** For a set of fixtures: does each need a reserve umpire under its association's rules? */
export async function reserveRequirementFor(db: Db, fixtures: Doc[]): Promise<(f: Doc) => boolean> {
  const assocs = [...new Set(fixtures.map((f) => String(f.owningAssociationId ?? "")).filter(Boolean))];
  const comps = [...new Set(fixtures.map((f) => String(f.seasonCompetitionId ?? "")).filter(Boolean))];
  const [ruleDocs, compDocs] = await Promise.all([
    assocs.length ? (db.collection("association_official_rules").find({ associationId: { $in: assocs } }).limit(500).toArray() as Promise<Doc[]>) : Promise.resolve([] as Doc[]),
    comps.length ? (db.collection("season_competitions").find({ seasonCompetitionId: { $in: comps } }, { projection: { seasonCompetitionId: 1, isTournament: 1, name: 1, displayName: 1 } }).limit(1000).toArray() as Promise<Doc[]>) : Promise.resolve([] as Doc[]),
  ]);
  const rules = new Map(ruleDocs.map((r) => [String(r.associationId), { reserveRequiredTournament: r.reserveRequiredTournament === true, reserveRequiredFinals: r.reserveRequiredFinals === true }]));
  const tournament = new Map(compDocs.map((c) => [String(c.seasonCompetitionId), isTournamentCompetition(c as never)]));
  return (f) => reserveRequired(rules.get(String(f.owningAssociationId ?? "")) ?? DEFAULT_RULES, { tournament: tournament.get(String(f.seasonCompetitionId ?? "")) === true, finals: isFinalsFixture(f) });
}
