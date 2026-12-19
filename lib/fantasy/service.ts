// lib/fantasy/service.ts — fantasy leagues: an association switches one on for a season competition, fans join (as many
// as they like) and tip the winner of each published game. Scoring happens when results are in and is safe to repeat.
import type { Db } from "mongodb";
import { cleanSquadSettings } from "@/lib/fantasy/squadRules";
import { cleanRules, cleanSponsors, cleanTip, finalScore, scoreTip, tipsLocked, DEFAULT_RULES, type LeagueRules, type TipIn, type LeagueSponsor } from "@/lib/fantasy/rules";

type Doc = Record<string, unknown>;
export const LEAGUES = "fantasy_leagues";
export const JOINS = "fantasy_joins";
export const TIPS = "fantasy_tips";
export const leagueIdFor = (seasonCompetitionId: string) => `fl-${seasonCompetitionId}`;
const str = (v: unknown) => String(v ?? "");

export interface LeagueSettings { enabled: boolean; name?: string; rules?: unknown; sponsors?: unknown; squad?: unknown }

/** An association switches a league on or off for one of its season competitions, and sets the rules. */
export async function setLeague(db: Db, o: { associationId: string; seasonCompetitionId: string; settings: LeagueSettings; by: string; now?: Date }): Promise<{ ok: true; leagueId: string } | { ok: false; error: string; status: number }> {
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: o.seasonCompetitionId, owningAssociationId: o.associationId }, { projection: { name: 1 } })) as Doc | null;
  if (!sc) return { ok: false, error: "That competition isn't one of yours.", status: 404 };
  const leagueId = leagueIdFor(o.seasonCompetitionId);
  const now = (o.now ?? new Date()).toISOString();
  const name = str(o.settings.name).trim().slice(0, 80) || str(sc.name) || "Fantasy league";
  await db.collection(LEAGUES).updateOne(
    { leagueId },
    { $set: { leagueId, seasonCompetitionId: o.seasonCompetitionId, associationId: o.associationId, name, competitionName: str(sc.name), enabled: o.settings.enabled === true, rules: cleanRules(o.settings.rules), ...(o.settings.squad !== undefined ? { squad: cleanSquadSettings(o.settings.squad) } : {}), ...(o.settings.sponsors !== undefined ? { sponsors: cleanSponsors(o.settings.sponsors) } : {}), updatedAt: now, updatedBy: o.by }, $setOnInsert: { createdAt: now } },
    { upsert: true },
  );
  return { ok: true, leagueId };
}

export interface LeagueSummary { leagueId: string; name: string; competition: string; association: string; players: number; joined: boolean; rules: LeagueRules }

/** The leagues anyone can see: those an association has switched on. */
export async function openLeagues(db: Db, fanId: string | null): Promise<LeagueSummary[]> {
  const leagues = (await db.collection(LEAGUES).find({ enabled: true }).sort({ createdAt: -1 }).limit(200).toArray()) as Doc[];
  if (!leagues.length) return [];
  const ids = leagues.map((l) => str(l.leagueId));
  const joins = (await db.collection(JOINS).find({ leagueId: { $in: ids } }, { projection: { leagueId: 1, fanId: 1 } }).limit(100000).toArray()) as Doc[];
  const count = new Map<string, number>(); const mine = new Set<string>();
  for (const j of joins) { count.set(str(j.leagueId), (count.get(str(j.leagueId)) ?? 0) + 1); if (fanId && j.fanId === fanId) mine.add(str(j.leagueId)); }
  const assocs = (await db.collection("associations").find({ $or: [{ associationId: { $in: leagues.map((l) => l.associationId) } }, { id: { $in: leagues.map((l) => l.associationId) } }] }, { projection: { associationId: 1, id: 1, name: 1 } }).toArray()) as Doc[];
  const aName = (id: unknown) => str(assocs.find((a) => a.associationId === id || a.id === id)?.name) || "Association";
  return leagues.map((l) => ({ leagueId: str(l.leagueId), name: str(l.name), competition: str(l.competitionName) || str(l.name), association: aName(l.associationId), players: count.get(str(l.leagueId)) ?? 0, joined: mine.has(str(l.leagueId)), rules: cleanRules(l.rules) }));
}

export async function joinLeague(db: Db, fanId: string, leagueId: string, now = new Date()): Promise<{ ok: boolean; error?: string; status?: number }> {
  const l = (await db.collection(LEAGUES).findOne({ leagueId, enabled: true })) as Doc | null;
  if (!l) return { ok: false, error: "That league isn't open.", status: 404 };
  await db.collection(JOINS).updateOne({ leagueId, fanId }, { $setOnInsert: { leagueId, fanId, joinedAt: now.toISOString() } }, { upsert: true });
  return { ok: true };
}

/** Leaves a league and removes that fan's tips in it. */
export async function leaveLeague(db: Db, fanId: string, leagueId: string): Promise<void> {
  await db.collection(JOINS).deleteMany({ leagueId, fanId });
  await db.collection(TIPS).deleteMany({ leagueId, fanId });
  await db.collection("fantasy_squad_picks").deleteMany({ leagueId, fanId });
}

/** Everything a fan's account holds in the league game, for deleting their account. */
export async function removeFanFromLeagues(db: Db, fanId: string): Promise<void> {
  await db.collection(JOINS).deleteMany({ fanId });
  await db.collection(TIPS).deleteMany({ fanId });
  await db.collection("fantasy_squad_picks").deleteMany({ fanId });
}

export interface RoundFixture { fixtureId: string; round: number | null; startsAt: string | null; venue: string; home: string; away: string; locked: boolean; final: { homeScore: number; awayScore: number } | null; tip: (TipIn & { points: number | null }) | null }

async function loadFixtures(db: Db, league: Doc): Promise<Doc[]> {
  const rows = (await db.collection("league_fixtures").find({ seasonCompetitionId: league.seasonCompetitionId, published: true }, { projection: { _id: 0 } }).limit(2000).toArray()) as Doc[];
  return rows.sort((a, b) => str(a.scheduledStart).localeCompare(str(b.scheduledStart)));
}

/** Marks every finished game's tips with their points. Safe to run again: only tips whose result has changed or is new are touched. */
export async function scoreLeague(db: Db, leagueId: string, now = new Date()): Promise<number> {
  const league = (await db.collection(LEAGUES).findOne({ leagueId })) as Doc | null;
  if (!league) return 0;
  const rules = cleanRules(league.rules);
  let changed = 0;
  for (const f of await loadFixtures(db, league)) {
    const fin = finalScore(f as never);
    if (!fin) continue;
    const key = `${fin.homeScore}-${fin.awayScore}|${rules.pointsWinner}|${rules.pointsExactScore}`;
    const tips = (await db.collection(TIPS).find({ leagueId, fixtureId: f.fixtureId, scoredFor: { $ne: key } }).limit(100000).toArray()) as Doc[];
    for (const t of tips) {
      const s = scoreTip({ pick: t.pick as TipIn["pick"], homeScore: t.homeScore as number | null, awayScore: t.awayScore as number | null }, fin, rules);
      await db.collection(TIPS).updateOne({ _id: t._id as never }, { $set: { points: s.points, correct: s.correct, exact: s.exact, scoredFor: key, scoredAt: now.toISOString() } });
      changed++;
    }
  }
  return changed;
}

export interface LeagueView { league: { leagueId: string; name: string; rules: LeagueRules; sponsors: LeagueSponsor[] }; joined: boolean; fixtures: RoundFixture[]; mine: { points: number; correct: number; tipped: number; scored: number } | null }

export async function leagueView(db: Db, leagueId: string, fanId: string | null, now = new Date()): Promise<LeagueView | null> {
  const league = (await db.collection(LEAGUES).findOne({ leagueId, enabled: true })) as Doc | null;
  if (!league) return null;
  await scoreLeague(db, leagueId, now);
  const rules = cleanRules(league.rules);
  const fixtures = (await loadFixtures(db, league)).filter((f) => f.homeTeamId && f.awayTeamId && !/^(tbc|winner|loser|placeholder)/i.test(str(f.homeTeamId)) && !/^(tbc|winner|loser|placeholder)/i.test(str(f.awayTeamId)));
  const teamIds = [...new Set(fixtures.flatMap((f) => [str(f.homeTeamId), str(f.awayTeamId)]))];
  const teams = teamIds.length ? ((await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray()) as Doc[]) : [];
  const nm = (id: unknown) => { const t = teams.find((x) => x.teamId === id); return str(t?.displayName || t?.name) || "TBC"; };
  const joined = fanId ? Boolean(await db.collection(JOINS).findOne({ leagueId, fanId })) : false;
  const tips = fanId && joined ? ((await db.collection(TIPS).find({ leagueId, fanId }).limit(5000).toArray()) as Doc[]) : [];
  const tipOf = new Map(tips.map((t) => [str(t.fixtureId), t]));
  const rows: RoundFixture[] = fixtures.map((f) => {
    const t = tipOf.get(str(f.fixtureId));
    return {
      fixtureId: str(f.fixtureId), round: typeof f.round === "number" ? f.round : null, startsAt: f.scheduledStart ? str(f.scheduledStart) : null, venue: str(f.venueName),
      home: nm(f.homeTeamId), away: nm(f.awayTeamId), locked: tipsLocked(f.scheduledStart as string | null, rules, now), final: finalScore(f as never),
      tip: t ? { pick: t.pick as TipIn["pick"], homeScore: (t.homeScore as number | null) ?? null, awayScore: (t.awayScore as number | null) ?? null, points: typeof t.points === "number" ? t.points : null } : null,
    };
  });
  const scored = tips.filter((t) => typeof t.points === "number");
  return {
    league: { leagueId, name: str(league.name), rules, sponsors: cleanSponsors(league.sponsors) }, joined, fixtures: rows,
    mine: fanId && joined ? { points: scored.reduce((n, t) => n + Number(t.points), 0), correct: scored.filter((t) => t.correct === true).length, tipped: tips.length, scored: scored.length } : null,
  };
}

/** Saves a fan's tips. Each one is checked on its own, so a locked game doesn't stop the others. */
export async function saveTips(db: Db, o: { fanId: string; leagueId: string; tips: unknown[]; now?: Date }): Promise<{ ok: true; saved: string[]; rejected: { fixtureId: string; error: string }[] } | { ok: false; error: string; status: number }> {
  const now = o.now ?? new Date();
  const league = (await db.collection(LEAGUES).findOne({ leagueId: o.leagueId, enabled: true })) as Doc | null;
  if (!league) return { ok: false, error: "That league isn't open.", status: 404 };
  if (!(await db.collection(JOINS).findOne({ leagueId: o.leagueId, fanId: o.fanId }))) return { ok: false, error: "Join the league first.", status: 403 };
  const rules = cleanRules(league.rules);
  const fixtures = new Map((await loadFixtures(db, league)).map((f) => [str(f.fixtureId), f]));
  const saved: string[] = []; const rejected: { fixtureId: string; error: string }[] = [];
  for (const raw of o.tips.slice(0, 60)) {
    const fixtureId = str((raw as Doc | null)?.fixtureId);
    const f = fixtures.get(fixtureId);
    if (!f) { rejected.push({ fixtureId, error: "That game isn't in this league." }); continue; }
    if (tipsLocked(f.scheduledStart as string | null, rules, now)) { rejected.push({ fixtureId, error: "Tips for this game have closed." }); continue; }
    const t = cleanTip(raw);
    if (!t.ok) { rejected.push({ fixtureId, error: t.error }); continue; }
    await db.collection(TIPS).updateOne(
      { leagueId: o.leagueId, fanId: o.fanId, fixtureId },
      { $set: { pick: t.value.pick, homeScore: t.value.homeScore ?? null, awayScore: t.value.awayScore ?? null, updatedAt: now.toISOString() }, $setOnInsert: { leagueId: o.leagueId, fanId: o.fanId, fixtureId, createdAt: now.toISOString() }, $unset: { scoredFor: "", points: "", correct: "", exact: "" } },
      { upsert: true },
    );
    saved.push(fixtureId);
  }
  return { ok: true, saved, rejected };
}

export { DEFAULT_RULES };
