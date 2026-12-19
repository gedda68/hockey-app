// lib/fantasy/squad.ts — the player squad game. A fan picks 11 adult players who opted in, inside a salary cap, and scores from
// what those players do in real games: goals, cards, the keeper's clean sheet and the 3-2-1 best on ground.
// Squads can be changed any time. A round counts the squad as it stood when the round's first game started.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { ageOn } from "@/lib/privacy/consent";
import { memberPublicName } from "@/lib/data/matchPlayers";
import { canPlayFantasy } from "@/lib/fantasy/squadOptIn";
import { rankRows, type BoardRow, type RankedRow } from "@/lib/fantasy/board";
import { hiddenFans } from "@/lib/fantasy/moderation";
import { finalScore } from "@/lib/fantasy/rules";
import { JOINS, LEAGUES, joinLeague } from "@/lib/fantasy/service";
import { bestOnGroundPoints, checkSquad, gamePoints, playerPrice, positionOf, squadSettings, SQUAD_SIZE, type EventLike, type Position } from "@/lib/fantasy/squadRules";

type Doc = Record<string, unknown>;
export const PICKS = "fantasy_squad_picks";
const str = (v: unknown) => String(v ?? "");
const isPlaceholder = (id: unknown) => !id || /^(tbc|winner|loser|placeholder)/i.test(str(id));

async function loadLeague(db: Db, leagueId: string): Promise<Doc | null> {
  return (await db.collection(LEAGUES).findOne({ leagueId, enabled: true })) as Doc | null;
}

interface Round { key: string; lockAt: string; points: Map<string, number> }
interface Scored { rounds: Round[]; totals: Map<string, { points: number; games: number }> }

/** Every finished game's points for every player who played, grouped by round. Rounds lock at their first game's start. */
export async function scoreFixtures(db: Db, league: Doc): Promise<Scored> {
  const fixtures = (await db.collection("league_fixtures").find({ seasonCompetitionId: league.seasonCompetitionId, published: true }, { projection: { _id: 0, fixtureId: 1, round: 1, scheduledStart: 1, homeTeamId: 1, awayTeamId: 1, status: 1, resultStatus: 1, result: 1, matchEvents: 1 } }).limit(2000).toArray()) as Doc[];
  const key = (f: Doc) => (typeof f.round === "number" ? `r${f.round}` : `f${str(f.fixtureId)}`);
  const lock = new Map<string, string>();
  for (const f of fixtures) { const s = str(f.scheduledStart); if (s && (!lock.has(key(f)) || s < lock.get(key(f))!)) lock.set(key(f), s); }
  const done = fixtures.filter((f) => finalScore(f as never) && !isPlaceholder(f.homeTeamId) && !isPlaceholder(f.awayTeamId));
  const ids = done.map((f) => str(f.fixtureId));
  const lineups = ids.length ? ((await db.collection("fixture_lineups").find({ fixtureId: { $in: ids } }, { projection: { fixtureId: 1, teamId: 1, players: 1 } }).limit(5000).toArray()) as Doc[]) : [];
  const votes = ids.length ? ((await db.collection("match_vote_rounds").find({ fixtureId: { $in: ids }, status: "closed" }, { projection: { fixtureId: 1, teamId: 1, kind: 1, tally: 1 } }).limit(5000).toArray()) as Doc[]) : [];
  const byRound = new Map<string, Map<string, number>>();
  const totals = new Map<string, { points: number; games: number }>();
  for (const f of done) {
    const fid = str(f.fixtureId);
    const events = ((f.matchEvents as EventLike[] | undefined) ?? []).filter((e) => e && typeof e === "object");
    const fr = votes.filter((v) => v.fixtureId === fid);
    const officials = fr.find((v) => v.kind === "officials");
    for (const lu of lineups.filter((l) => l.fixtureId === fid)) {
      const round = officials ?? fr.find((v) => v.teamId === lu.teamId);
      const best = bestOnGroundPoints(((round?.tally as { memberId: string; points: number }[] | undefined) ?? []).map((t) => ({ memberId: str(t.memberId), points: Number(t.points) || 0 })));
      for (const p of (lu.players as Doc[] | undefined) ?? []) {
        if (!p?.memberId || p.didNotPlay === true) continue;
        const memberId = str(p.memberId);
        const pts = gamePoints({ player: { memberId, teamId: str(lu.teamId), isGoalkeeper: p.isGoalkeeper === true, didNotPlay: false }, events, best });
        const m = byRound.get(key(f)) ?? new Map<string, number>();
        m.set(memberId, (m.get(memberId) ?? 0) + pts); byRound.set(key(f), m);
        const t = totals.get(memberId) ?? { points: 0, games: 0 };
        totals.set(memberId, { points: t.points + pts, games: t.games + 1 });
      }
    }
  }
  return { rounds: [...byRound.entries()].map(([k, points]) => ({ key: k, lockAt: lock.get(k) ?? "", points })), totals };
}

export interface PoolPlayer { memberId: string; name: string; team: string; price: number; points: number; games: number; position: Position }

/** Adults who opted in and are registered to a team in this competition, with their salary from form. */
export async function playerPool(db: Db, league: Doc, scored?: Scored, on = new Date()): Promise<PoolPlayer[]> {
  const fixtures = (await db.collection("league_fixtures").find({ seasonCompetitionId: league.seasonCompetitionId, published: true }, { projection: { homeTeamId: 1, awayTeamId: 1 } }).limit(2000).toArray()) as Doc[];
  const teamIds = [...new Set(fixtures.flatMap((f) => [f.homeTeamId, f.awayTeamId]).filter((t) => !isPlaceholder(t)).map(str))];
  if (!teamIds.length) return [];
  const members = (await db.collection("members").find({ "privacy.fantasyPlayer": true, "teamRegistrations.teamId": { $in: teamIds } }, { projection: { memberId: 1, personalInfo: 1, privacy: 1, teamRegistrations: 1, "playerInfo.primaryPosition": 1 } }).limit(3000).toArray()) as Doc[];
  const teams = (await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray()) as Doc[];
  const sc = scored ?? (await scoreFixtures(db, league));
  const out: PoolPlayer[] = [];
  for (const m of members) {
    const pi = (m.personalInfo ?? {}) as Doc; const priv = (m.privacy ?? {}) as Doc;
    const dob = pi.dateOfBirth instanceof Date ? pi.dateOfBirth.toISOString() : typeof pi.dateOfBirth === "string" ? pi.dateOfBirth : undefined;
    if (ageOn(dob, on) === null || !canPlayFantasy(dob, priv.protected === true, on) || priv.fantasyPlayer !== true) continue;
    const reg = ((m.teamRegistrations as Doc[] | undefined) ?? []).find((r) => teamIds.includes(str(r.teamId)) && (r.status === undefined || r.status === "active"));
    if (!reg) continue;
    const t = teams.find((x) => x.teamId === reg.teamId);
    const tot = sc.totals.get(str(m.memberId)) ?? { points: 0, games: 0 };
    const position = positionOf(reg.position) ?? positionOf(((m.playerInfo ?? {}) as Doc).primaryPosition);
    if (!position) continue; // the squad shape needs a position, so players without one can't be picked
    out.push({ memberId: str(m.memberId), name: memberPublicName(m, "Player"), team: str(t?.displayName || t?.name) || "Team", price: playerPrice(tot.points, tot.games), points: tot.points, games: tot.games, position });
  }
  return out.sort((a, b) => b.price - a.price || a.name.localeCompare(b.name));
}

type R<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

/** Saves a squad as a new pick. Earlier picks are kept, because a round counts the squad as it stood when the round began. */
export async function saveSquad(db: Db, o: { fanId: string; leagueId: string; playerIds: unknown; now?: Date }): Promise<R<{ cost: number; cap: number }>> {
  const league = await loadLeague(db, o.leagueId);
  const set = squadSettings(league);
  if (!league || !set.enabled) return { ok: false, error: "The squad game isn't on for this league.", status: 404 };
  const j = await joinLeague(db, o.fanId, o.leagueId, o.now);
  if (!j.ok) return { ok: false, error: j.error ?? "That league isn't open.", status: j.status ?? 404 };
  const pool = await playerPool(db, league, undefined, o.now);
  const c = checkSquad(o.playerIds, new Map(pool.map((p) => [p.memberId, { price: p.price, position: p.position }])), set.cap);
  if (!c.ok) return { ok: false, error: c.error, status: 400 };
  await db.collection(PICKS).insertOne({ pickId: `sp-${randomUUID()}`, leagueId: o.leagueId, fanId: o.fanId, playerIds: (o.playerIds as unknown[]).map(str), cost: c.cost, at: (o.now ?? new Date()).toISOString() });
  return { ok: true, cost: c.cost, cap: set.cap };
}

export interface SquadView { enabled: boolean; cap: number; size: number; pool: PoolPlayer[]; mine: { playerIds: string[]; cost: number; points: number } | null }

export async function squadView(db: Db, leagueId: string, fanId: string | null, on = new Date()): Promise<SquadView | null> {
  const league = await loadLeague(db, leagueId);
  if (!league) return null;
  const set = squadSettings(league);
  if (!set.enabled) return { enabled: false, cap: set.cap, size: SQUAD_SIZE, pool: [], mine: null };
  const scored = await scoreFixtures(db, league);
  const pool = await playerPool(db, league, scored, on);
  const picks = fanId ? await picksFor(db, leagueId, [fanId]) : [];
  const mine = picks.length ? picks[picks.length - 1] : null;
  return { enabled: true, cap: set.cap, size: SQUAD_SIZE, pool, mine: mine ? { playerIds: mine.playerIds, cost: mine.cost, points: pointsFor(picks, scored.rounds) } : null };
}

interface Pick { fanId: string; playerIds: string[]; cost: number; at: string }
async function picksFor(db: Db, leagueId: string, fanIds?: string[]): Promise<Pick[]> {
  const rows = (await db.collection(PICKS).find(fanIds ? { leagueId, fanId: { $in: fanIds } } : { leagueId }, { projection: { fanId: 1, playerIds: 1, cost: 1, at: 1 } }).limit(200000).toArray()) as Doc[];
  return rows.map((r) => ({ fanId: str(r.fanId), playerIds: ((r.playerIds as unknown[]) ?? []).map(str), cost: Number(r.cost) || 0, at: str(r.at) })).sort((a, b) => a.at.localeCompare(b.at));
}

/** One fan's total: each round that has started counts the latest squad picked before that round's first game. */
export function pointsFor(picks: Pick[], rounds: Round[]): number {
  let total = 0;
  for (const r of rounds) {
    if (!r.lockAt) continue;
    const pick = [...picks].reverse().find((p) => p.at <= r.lockAt);
    if (!pick) continue;
    for (const id of pick.playerIds) total += r.points.get(id) ?? 0;
  }
  return total;
}

export interface SquadBoard { rows: RankedRow[]; total: number; me: RankedRow | null }

/** Squad game leaderboard: nicknames and points only; people hidden by the association are left out. */
export async function squadBoard(db: Db, leagueId: string, fanId: string | null): Promise<SquadBoard> {
  const league = await loadLeague(db, leagueId);
  if (!league || !squadSettings(league).enabled) return { rows: [], total: 0, me: null };
  const hidden = await hiddenFans(db, leagueId);
  const joined = new Set(((await db.collection(JOINS).find({ leagueId }, { projection: { fanId: 1 } }).limit(100000).toArray()) as Doc[]).map((j) => str(j.fanId)));
  const all = await picksFor(db, leagueId);
  const fans = [...new Set(all.map((p) => p.fanId))].filter((id) => joined.has(id) && (!hidden.has(id) || id === fanId));
  if (!fans.length) return { rows: [], total: 0, me: null };
  const nicks = (await db.collection("fan_accounts").find({ fanId: { $in: fans }, status: "active" }, { projection: { fanId: 1, nickname: 1 } }).limit(100000).toArray()) as Doc[];
  const nick = new Map(nicks.map((n) => [str(n.fanId), str(n.nickname)]));
  const scored = await scoreFixtures(db, league);
  const rows: BoardRow[] = fans.filter((id) => nick.has(id)).map((id) => ({ fanId: id, nickname: nick.get(id)!, points: pointsFor(all.filter((p) => p.fanId === id), scored.rounds), correct: 0, exact: 0, tipped: 0 }));
  const ranked = rankRows(rows);
  const strip = (r: RankedRow): RankedRow => ({ ...r, fanId: r.fanId === fanId ? "me" : "" });
  const me = fanId ? ranked.find((r) => r.fanId === fanId) : undefined;
  return { rows: ranked.slice(0, 50).map(strip), total: ranked.length, me: me ? strip(me) : null };
}

export async function removeFanSquads(db: Db, fanId: string): Promise<void> {
  await db.collection(PICKS).deleteMany({ fanId });
}
