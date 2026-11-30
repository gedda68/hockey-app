// lib/draw/finalsFill.ts
// Finals games are created up front with placeholder teams ("Position 2", "Winner of game 1"). As results come in
// this works out who fills each placeholder; an administrator confirms before it is applied. Pure: no database.
//
// Ladder ties: the ladder is ordered by points, then goal difference, then goals for, then team id, so the order is
// always settled without a human step.

import { resolveSlot, slotText, type FinalsGame, type Slot } from "@/lib/draw/finals";

export const PLACEHOLDER_PREFIX = "slot:";
export const slotId = (s: Slot): string => `${PLACEHOLDER_PREFIX}${s.kind}:${s.kind === "pos" ? s.pos : s.game}`;
export const isPlaceholder = (teamId: unknown): boolean => typeof teamId === "string" && teamId.startsWith(PLACEHOLDER_PREFIX);

export function parseSlotId(id: string): Slot | null {
  const m = /^slot:(pos|winner|loser|through):(\d+)$/.exec(id);
  if (!m) return null;
  const n = Number(m[2]);
  return m[1] === "pos" ? { kind: "pos", pos: n } : { kind: m[1] as "winner" | "loser" | "through", game: n };
}

/** What a team id shows as on the draw: the team's name, or the placeholder in words. */
export function teamLabel(teamId: string, nameOf: (id: string) => string | undefined): string {
  const s = parseSlotId(teamId);
  return s ? slotText(s) : nameOf(teamId) ?? teamId;
}

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** How a drawn finals game is settled: the better regular-season ladder position goes through, or a shootout is played. */
export type FinalsTiebreak = "ladder" | "shootout";
export interface FinalsMeta { game: number; week: number; name: string; home: Slot; away: Slot; grandFinal: boolean; tiebreak?: FinalsTiebreak; discipline?: "field" | "indoor" }

/** Who won and lost a played game, or null when there is no clear winner yet. */
export function winnerLoser(f: Doc, requiresApproval: boolean, ladder: string[] = []): { winner: string; loser: string } | null {
  const r = f.result;
  if (!r || isPlaceholder(f.homeTeamId) || isPlaceholder(f.awayTeamId)) return null;
  if (requiresApproval ? f.resultStatus !== "approved" : f.status !== "completed") return null;
  const home = String(f.homeTeamId), away = String(f.awayTeamId);
  if (r.resultType === "forfeit" && r.forfeitingTeamId) return r.forfeitingTeamId === home ? { winner: away, loser: home } : { winner: home, loser: away };
  if (r.resultType === "abandoned") return null;
  const h = r.homeScore, a = r.awayScore;
  if (typeof h !== "number" || typeof a !== "number") return null;
  if (h !== a) return h > a ? { winner: home, loser: away } : { winner: away, loser: home };
  if ((f.finals as FinalsMeta | undefined)?.tiebreak === "ladder") {
    const hp = ladder.indexOf(home), ap = ladder.indexOf(away);
    if (hp < 0 || ap < 0 || hp === ap) return null;
    return hp < ap ? { winner: home, loser: away } : { winner: away, loser: home };
  }
  const sh = r.shootoutHomeScore, sa = r.shootoutAwayScore;
  if (typeof sh === "number" && typeof sa === "number" && sh !== sa) return sh > sa ? { winner: home, loser: away } : { winner: away, loser: home };
  return null; // a drawn final needs a shootout or the result correcting
}

export interface Proposal { fixtureId: string; game: number; gameName: string; side: "home" | "away"; from: string; to: string; because: string }
export interface FillResult { proposals: Proposal[]; blocked: { fixtureId: string; game: number; message: string }[]; waitingFor: string }

/**
 * What would change now. `regularSeasonDone` stops ladder positions being filled while rounds are still being played.
 * A game that has already been played is never changed; if an earlier result was corrected so that it now disagrees,
 * it is listed in `blocked` for a person to sort out.
 */
export function proposeFills(finals: Doc[], ladder: string[], regularSeasonDone: boolean, requiresApproval: boolean): FillResult {
  const results: Record<number, { winner: string; loser: string } | undefined> = {};
  for (const f of finals) { const g = (f.finals as FinalsMeta | undefined)?.game; if (g) results[g] = winnerLoser(f, requiresApproval, ladder) ?? undefined; }
  const proposals: Proposal[] = [], blocked: FillResult["blocked"] = [];
  for (const f of finals) {
    const meta = f.finals as FinalsMeta | undefined;
    if (!meta) continue;
    const played = !!f.result;
    for (const side of ["home", "away"] as const) {
      const slot = side === "home" ? meta.home : meta.away;
      if (slot.kind === "pos" && !regularSeasonDone) continue;
      const want = resolveSlot(slot, ladder, results);
      const cur = String(side === "home" ? f.homeTeamId : f.awayTeamId);
      if (!want || want === cur) continue;
      if (played) { blocked.push({ fixtureId: String(f.fixtureId), game: meta.game, message: `${meta.name} has been played with ${cur}, but ${want} now fills ${slotText(slot)}. An earlier result may have been corrected.` }); continue; }
      proposals.push({ fixtureId: String(f.fixtureId), game: meta.game, gameName: meta.name, side, from: cur, to: want, because: slotText(slot) });
    }
  }
  const open = finals.filter((f) => isPlaceholder(f.homeTeamId) || isPlaceholder(f.awayTeamId)).length;
  const waitingFor = proposals.length ? "" : open ? (regularSeasonDone ? "the next finals result" : "the regular season to finish") : "";
  return { proposals, blocked, waitingFor };
}

/** The finals fixtures to insert for a plan, placeholders in place. `placed` comes from placeFinals. */
export function finalsFixtureDocs(
  sc: { seasonCompetitionId: string; competitionId: string; owningAssociationId: string },
  games: FinalsGame[], baseRound: number,
  placed: { game: FinalsGame; start: string; end: string; pitchId: string; venueId: string; venueName: string }[],
  userId: string, now = new Date().toISOString(),
  rules: { tiebreak?: FinalsTiebreak; discipline?: "field" | "indoor" } = {},
): Doc[] {
  return games.map((g) => {
    const p = placed.find((x) => x.game.game === g.game);
    return {
      fixtureId: `fx-${sc.seasonCompetitionId}-finals-g${g.game}`, seasonCompetitionId: sc.seasonCompetitionId, competitionId: sc.competitionId, owningAssociationId: sc.owningAssociationId,
      round: baseRound + g.week, homeTeamId: slotId(g.home), awayTeamId: slotId(g.away), status: "scheduled",
      venueId: p?.venueId ?? null, venueName: p?.venueName ?? null, pitchId: p?.pitchId ?? null, addressLine: null,
      scheduledStart: p?.start ?? null, scheduledEnd: p?.end ?? null, timezone: "Australia/Brisbane", published: false, publishedAt: null,
      result: null, resultStatus: null, resultSubmittedAt: null, resultSubmittedBy: null, resultApprovedAt: null, resultApprovedBy: null, legacyMatchId: null,
      umpires: null, matchEvents: null, matchLevel: "finals",
      finals: { game: g.game, week: g.week, name: g.name, home: g.home, away: g.away, grandFinal: g.grandFinal, tiebreak: rules.tiebreak ?? "shootout", discipline: rules.discipline ?? "field" } satisfies FinalsMeta,
      createdAt: now, createdBy: userId,
    };
  });
}
