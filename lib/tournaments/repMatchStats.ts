// lib/tournaments/repMatchStats.ts
// Players and goals for representative tournament games (state titles, national championships, carnivals).
// A "match sheet" on a rep fixture names who played for each side and the goals, assists, saves and cards. A player's
// representative record is then counted by event. Card counts only: reasons are never stored here.
import type { Db } from "mongodb";
import { aggregatePlayerStatsForSeason, MATCH_EVENT_KINDS, type MatchEventKind, type MatchEventStored } from "@/lib/competitions/playerSeasonStats";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface SheetEventInput { kind: MatchEventKind | "assist_only"; side: "home" | "away"; memberId: string; assistMemberId?: string | null; minute?: number | null }
export interface SheetInput { homePlayerIds: string[]; awayPlayerIds: string[]; events: SheetEventInput[] }
export interface SheetSquads { home: string[]; away: string[] }

export interface StatLine { matches: number; goals: number; assists: number; gkSaves: number; green: number; yellow: number; red: number }
export const emptyLine = (): StatLine => ({ matches: 0, goals: 0, assists: 0, gkSaves: 0, green: 0, yellow: 0, red: 0 });
export const addLines = (a: StatLine, b: StatLine): StatLine => ({ matches: a.matches + b.matches, goals: a.goals + b.goals, assists: a.assists + b.assists, gkSaves: a.gkSaves + b.gkSaves, green: a.green + b.green, yellow: a.yellow + b.yellow, red: a.red + b.red });

/** Pure: check a sheet against the two squads and turn it into stored fields. Returns an error message when it can't be saved. */
export function buildSheet(input: SheetInput, squads: SheetSquads, ids: { home: string; away: string }, newId: () => string): { error: string } | { playerIds: string[]; homePlayerIds: string[]; awayPlayerIds: string[]; matchEvents: MatchEventStored[] } {
  const homeSet = new Set(squads.home), awaySet = new Set(squads.away);
  const home = [...new Set(input.homePlayerIds)], away = [...new Set(input.awayPlayerIds)];
  if (home.some((m) => !homeSet.has(m)) || away.some((m) => !awaySet.has(m))) return { error: "Everyone who played must be in that team's tournament squad." };
  if (home.length > 18 || away.length > 18) return { error: "A team can use at most 18 players in a game." };
  const played = { home: new Set(home), away: new Set(away) };
  const matchEvents: MatchEventStored[] = [];
  for (const e of input.events) {
    if (!(MATCH_EVENT_KINDS as readonly string[]).includes(e.kind)) return { error: "Unknown event type." };
    if (!played[e.side].has(e.memberId)) return { error: "Goals, saves and cards can only go to a player named as having played for that side." };
    if (e.assistMemberId && !played[e.side].has(e.assistMemberId)) return { error: "An assist must go to a player who played for the same side." };
    matchEvents.push({ eventId: newId(), kind: e.kind as MatchEventKind, teamId: e.side === "home" ? ids.home : ids.away, memberId: e.memberId, assistMemberId: e.assistMemberId ?? null, minute: e.minute ?? null, period: null, notes: null });
  }
  return { playerIds: [...home, ...away], homePlayerIds: home, awayPlayerIds: away, matchEvents };
}

export interface RepEventLine { tournamentId: string; title: string; season: string; level: string; ageGroup: string; team: string; line: StatLine }

/** Pure: one player's record for one tournament from its fixtures (only games with a result are counted). */
export function lineForTournament(memberId: string, fixtures: Doc[], requiresApproval: boolean): { team: string; line: StatLine } {
  const played = fixtures.filter((f) => (f.playerIds as string[] | undefined)?.includes(memberId) && f.result != null && (!requiresApproval || f.resultStatus === "approved"));
  const forAgg = played.map((f) => ({ fixtureId: String(f.fixtureId), round: 0, homeTeamId: String(f.homeEntryId), awayTeamId: String(f.awayEntryId), status: f.status, result: f.result, resultStatus: f.resultStatus, matchEvents: f.matchEvents }));
  const t = aggregatePlayerStatsForSeason(forAgg, requiresApproval).totalsByMember.get(memberId);
  const first = played[0];
  const team = first ? String((first.homePlayerIds as string[] | undefined)?.includes(memberId) ? first.homeTeamName ?? "" : first.awayTeamName ?? "") : "";
  return { team, line: { matches: played.length, goals: t?.goals ?? 0, assists: t?.assists ?? 0, gkSaves: t?.gkSaves ?? 0, green: t?.greenCards ?? 0, yellow: t?.yellowCards ?? 0, red: t?.redCards ?? 0 } };
}

export async function loadRepGameStats(db: Db, memberId: string): Promise<RepEventLine[]> {
  const fixtures = (await db.collection("rep_tournament_fixtures").find({ playerIds: memberId, published: true }).limit(500).toArray()) as Doc[];
  if (!fixtures.length) return [];
  const tids = [...new Set(fixtures.map((f) => String(f.tournamentId)))];
  const tournaments = (await db.collection("rep_tournaments").find({ tournamentId: { $in: tids } }).toArray()) as Doc[];
  const assocIds = [...new Set(tournaments.map((t) => String(t.brandingAssociationId ?? t.hostId ?? "")).filter(Boolean))];
  const assocs = assocIds.length ? ((await db.collection("associations").find({ associationId: { $in: assocIds } }, { projection: { associationId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const assocName = new Map(assocs.map((a) => [String(a.associationId), String(a.name ?? "")]));
  const out: RepEventLine[] = [];
  for (const t of tournaments) {
    const id = String(t.tournamentId);
    const { team, line } = lineForTournament(memberId, fixtures.filter((f) => String(f.tournamentId) === id), Boolean(t.resultApprovalRequired));
    if (!line.matches) continue;
    out.push({ tournamentId: id, title: String(t.title ?? ""), season: String(t.startDate ?? "").slice(0, 4), level: assocName.get(String(t.brandingAssociationId ?? t.hostId ?? "")) ?? "", ageGroup: String(t.ageGroup ?? ""), team, line });
  }
  return out.sort((a, b) => b.season.localeCompare(a.season) || a.title.localeCompare(b.title));
}
