// lib/season/rollover.ts
// Season rollover for competitions: what the next season's competitions, teams and fees would be.
// Pure: the route loads the data, this decides, and the route writes only what the preview showed.
//
// Divisions can stay as they are, or move by tiers: divisions are listed top to bottom; the top `promote` teams of each
// division (except the top one) go up a tier, the bottom `relegate` teams of each division (except the lowest) go down.
// New teams entering after the rollover start in the lowest division.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type DivisionMode = "same" | "tiers";
export interface RolloverOption { mode: DivisionMode; promote: number; relegate: number; /** Teams that stay in their division whatever the ladder says (a club that declines promotion, say). */ stay?: string[] }
export const DEFAULT_OPTION: RolloverOption = { mode: "same", promote: 1, relegate: 1 };

/** "2026" → "2027". Null for seasons that aren't a plain year. */
export function nextSeason(season: string): string | null {
  return /^\d{4}$/.test(season) ? String(Number(season) + 1) : null;
}

export interface TeamMove { teamId: string; fromDivisionId: string | null; toDivisionId: string | null; outcome: "promoted" | "relegated" | "same" }

/**
 * Where each team goes. `ladder` is the whole competition's ladder, best first; `divisionOf` says which division a team
 * played in. Teams whose division isn't one of the listed tiers stay put. A promotion and relegation count never moves more
 * teams than a division has, and a team is never both promoted and relegated.
 */
export function planTierMoves(divisionIds: string[], ladder: string[], divisionOf: Record<string, string | null | undefined>, promote: number, relegate: number): TeamMove[] {
  const moves: TeamMove[] = [];
  divisionIds.forEach((div, tier) => {
    const teams = ladder.filter((t) => divisionOf[t] === div);
    const up = tier > 0 ? Math.min(Math.max(0, Math.floor(promote)), teams.length) : 0;
    const down = tier < divisionIds.length - 1 ? Math.min(Math.max(0, Math.floor(relegate)), Math.max(0, teams.length - up)) : 0;
    teams.forEach((t, i) => {
      if (i < up) moves.push({ teamId: t, fromDivisionId: div, toDivisionId: divisionIds[tier - 1], outcome: "promoted" });
      else if (i >= teams.length - down) moves.push({ teamId: t, fromDivisionId: div, toDivisionId: divisionIds[tier + 1], outcome: "relegated" });
      else moves.push({ teamId: t, fromDivisionId: div, toDivisionId: div, outcome: "same" });
    });
  });
  return moves;
}

/** The new season's name, swapping the old year for the new one where it appears. */
export function renameForSeason(label: unknown, from: string, to: string): string | undefined {
  return typeof label === "string" && label ? label.split(from).join(to) : undefined;
}

export interface FeeEntry { role: string; seasonYear: string; amountCents: number; currency?: string; gstIncluded?: boolean }
/** Next season's fees: last season's, raised by `percent` (rounded to the cent). Entries already there are left alone. */
export function nextSeasonFees(schedule: FeeEntry[] | null | undefined, from: string, to: string, percent: number): { add: FeeEntry[]; skipped: number } {
  const have = new Set((schedule ?? []).filter((e) => e.seasonYear === to).map((e) => e.role));
  const add: FeeEntry[] = []; let skipped = 0;
  for (const e of schedule ?? []) {
    if (e.seasonYear !== from) continue;
    if (have.has(e.role)) { skipped++; continue; }
    add.push({ ...e, seasonYear: to, amountCents: Math.max(0, Math.round(e.amountCents * (1 + (Number.isFinite(percent) ? percent : 0) / 100))) });
  }
  return { add, skipped };
}

export interface CompetitionPlan {
  fromSeasonCompetitionId: string; toSeasonCompetitionId: string; name: string; exists: boolean;
  option: RolloverOption; teams: { teamId: string; newTeamId: string; name: string; outcome: TeamMove["outcome"] | "same"; toDivisionId: string | null }[];
  entryDivisionId: string | null; warnings: string[];
}

export const newIds = (scId: string, to: string, from: string) => ({ seasonCompetitionId: scId.includes(from) ? scId.split(from).join(to) : `${scId}-${to}` });
export const newTeamId = (teamId: string, from: string, to: string) => (teamId.includes(from) ? teamId.split(from).join(to) : `${teamId}-${to}`);

/** The competition's plan: its new id, where its teams go, and anything the admin should know. */
export function planCompetition(sc: Doc, teams: Doc[], ladder: string[], from: string, to: string, option: RolloverOption, existingIds: Set<string>, name: string): CompetitionPlan {
  const toId = newIds(String(sc.seasonCompetitionId), to, from).seasonCompetitionId;
  const warnings: string[] = [];
  const tiers: string[] = (sc.divisions ?? []).map((d: Doc) => String(d.divisionId));
  const divisionOf: Record<string, string | null> = Object.fromEntries(teams.map((t) => [String(t.teamId), t.competitionDivisionId ? String(t.competitionDivisionId) : null]));
  let moves: TeamMove[] = [];
  if (option.mode === "tiers") {
    if (tiers.length < 2) warnings.push("Promotion and relegation needs at least two divisions, so teams stay where they are.");
    else {
      const ranked = [...ladder, ...teams.map((t) => String(t.teamId)).filter((t) => !ladder.includes(t))];
      moves = planTierMoves(tiers, ranked, divisionOf, option.promote, option.relegate);
      if (!ladder.length) warnings.push("There is no ladder yet, so promotion and relegation can't be worked out. Teams stay where they are.");
    }
  }
  const stay = new Set((option.stay ?? []).map(String));
  const moveOf = new Map(moves.map((m) => [m.teamId, m]));
  const noLadder = option.mode === "tiers" && !ladder.length;
  return {
    fromSeasonCompetitionId: String(sc.seasonCompetitionId), toSeasonCompetitionId: toId, name, exists: existingIds.has(toId), option,
    teams: teams.map((t) => {
      const m = noLadder || stay.has(String(t.teamId)) ? undefined : moveOf.get(String(t.teamId));
      return { teamId: String(t.teamId), newTeamId: newTeamId(String(t.teamId), from, to), name: String(t.displayName ?? t.name ?? t.teamId), outcome: m?.outcome ?? "same", toDivisionId: m?.toDivisionId ?? divisionOf[String(t.teamId)] ?? null };
    }),
    entryDivisionId: option.mode === "tiers" && tiers.length > 1 ? tiers[tiers.length - 1] : null,
    warnings,
  };
}

/** The new season competition document: settings carried over, dates cleared, draft until someone reviews it. */
export function nextSeasonCompetitionDoc(sc: Doc, plan: CompetitionPlan, from: string, to: string, userId: string, now: string): Doc {
  const { _id, ...rest } = sc; void _id;
  return {
    ...rest, seasonCompetitionId: plan.toSeasonCompetitionId, season: to, status: "draft",
    displayName: renameForSeason(sc.displayName, from, to) ?? sc.displayName,
    blockoutPeriods: [], specialMatchPeriods: [],
    ...(plan.entryDivisionId ? { newTeamEntryDivisionId: plan.entryDivisionId } : {}),
    rolledOverFrom: plan.fromSeasonCompetitionId, createdAt: now, updatedAt: now, createdBy: userId, updatedBy: userId,
  };
}

/** The new season's team: same club, name and grade, an empty roster, the division the plan chose. */
export function nextSeasonTeamDoc(team: Doc, move: CompetitionPlan["teams"][number], plan: CompetitionPlan, from: string, to: string, now: string): Doc {
  const { _id, roster, statistics, leadership, promotionHistory, ...rest } = team; void _id; void roster; void statistics; void leadership;
  return {
    ...rest, teamId: move.newTeamId, canonicalTeamId: team.canonicalTeamId ?? team.teamId, season: to, seasonCompetitionId: plan.toSeasonCompetitionId,
    competitionDivisionId: move.toDivisionId, roster: [], leadership: { viceCaptains: [] }, statistics: { totalRegistered: 0, totalAssigned: 0, totalGoalkeepers: 0, activeMembers: 0, inactiveMembers: 0, injuredMembers: 0 }, status: "active",
    promotionHistory: [...((promotionHistory as Doc[]) ?? []), { season: to, teamId: move.newTeamId, outcome: move.outcome, note: `Rolled over from ${from}`, recordedAt: now }],
    createdAt: now, updatedAt: now,
  };
}
