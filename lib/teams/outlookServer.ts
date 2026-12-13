// lib/teams/outlookServer.ts — a club's upcoming matches with, for each, who is away and whether the squad is named; and a reminder to the squad.
import type { Db } from "mongodb";
import { dayInZone } from "@/lib/member/availability";
import { unavailableOnDay } from "@/lib/member/availabilityLookup";
import { rsvpForFixture } from "@/lib/rsvp/lineup";
import { createRequest, remindNow, sendFirstAsk } from "@/lib/rsvp/process";
import { todayInZone } from "@/lib/member/availability";
import { activeRosterMemberIds } from "@/lib/officiating/umpireCoiAndAvailability";
import { assess, daysUntil, isKeeperRow, lineupNote, playerStatus, whenText, type Outlook } from "@/lib/teams/squadStatus";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface MatchOutlook {
  fixtureId: string; teamId: string; teamName: string; opponent: string; home: boolean; start: string; venue: string | null;
  when: string; outlook: Outlook; note: string | null; away: { memberId: string; name: string; note?: string }[]; asked: boolean;
}

const nameOf = (m: Doc) => `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() || String(m.name ?? m.memberId);

export async function loadOutlook(db: Db, clubId: string, opts: { days?: number; now?: Date } = {}): Promise<MatchOutlook[]> {
  const now = opts.now ?? new Date();
  const to = new Date(now.getTime() + (opts.days ?? 14) * 86400000).toISOString();
  const teams = (await db.collection("teams").find({ clubId, status: { $ne: "archived" } }, { projection: { teamId: 1, name: 1, roster: 1 } }).toArray()) as Doc[];
  const byId = new Map(teams.map((t) => [String(t.teamId), t]));
  if (!byId.size) return [];
  const own = [...byId.keys()];
  const fx = (await db.collection("league_fixtures").find({ $or: [{ homeTeamId: { $in: own } }, { awayTeamId: { $in: own } }], status: { $nin: ["cancelled", "completed"] }, scheduledStart: { $gte: now.toISOString(), $lte: to } }).sort({ scheduledStart: 1 }).limit(60).toArray()) as Doc[];
  if (!fx.length) return [];
  const others = [...new Set(fx.flatMap((f) => [f.homeTeamId, f.awayTeamId]).filter((t) => t && !byId.has(String(t))).map(String))];
  const otherTeams = others.length ? ((await db.collection("teams").find({ teamId: { $in: others } }, { projection: { teamId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const oppName = new Map([...teams, ...otherTeams].map((t) => [String(t.teamId), String(t.name ?? t.teamId)]));
  const lineups = (await db.collection(FIXTURE_LINEUPS_COLLECTION).find({ fixtureId: { $in: fx.map((f) => f.fixtureId) }, teamId: { $in: own } }, { projection: { fixtureId: 1, teamId: 1, players: 1 } }).toArray()) as Doc[];
  const named = new Map(lineups.map((l) => [`${l.fixtureId}|${l.teamId}`, Array.isArray(l.players) ? l.players.length : 0]));
  const today = dayInZone(now) ?? now.toISOString().slice(0, 10);
  const out: MatchOutlook[] = [];
  const allIds = new Set<string>();
  for (const t of teams) for (const id of activeRosterMemberIds(t)) allIds.add(id);
  const people = allIds.size ? ((await db.collection("members").find({ memberId: { $in: [...allIds] } }, { projection: { memberId: 1, personalInfo: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const personName = new Map(people.map((m) => [String(m.memberId), nameOf(m)]));

  for (const f of fx) {
    const day = dayInZone(String(f.scheduledStart));
    if (!day) continue;
    for (const tid of [f.homeTeamId, f.awayTeamId].map(String).filter((t) => byId.has(t))) {
      const team = byId.get(tid)!;
      const squad = [...activeRosterMemberIds(team)];
      const gone = await unavailableOnDay(db, squad, day);
      const rsvp = await rsvpForFixture(db, { fixtureId: String(f.fixtureId), teamId: tid, matchDay: day });
      const awayIds = new Set(squad.filter((id) => gone.has(id)));
      const st = squad.map((id) => playerStatus(awayIds, rsvp?.answers[id]?.answer, id));
      const cant = st.filter((x) => x === "away" || x === "out").length;
      const away = squad.filter((id, i) => st[i] === "away" || st[i] === "out").map((id) => ({ memberId: id, name: personName.get(id) ?? id, ...(gone.get(id)?.note ? { note: gone.get(id)!.note } : rsvp?.answers[id]?.note ? { note: rsvp.answers[id].note } : {}) }));
      const answers = rsvp ? { confirmed: st.filter((x) => x === "in").length, maybe: st.filter((x) => x === "maybe").length, waiting: st.filter((x) => x === "waiting").length } : null;
      const keepers = (Array.isArray(team.roster) ? (team.roster as Doc[]) : []).filter((r) => isKeeperRow(r) && squad.includes(String(r.memberId)) && st[squad.indexOf(String(r.memberId))] !== "away" && st[squad.indexOf(String(r.memberId))] !== "out").length;
      const o = assess({ squad: squad.length, keepersAvailable: keepers, away: cant, named: named.get(`${f.fixtureId}|${tid}`) ?? 0, answers });
      const n = daysUntil(day, today);
      const home = String(f.homeTeamId) === tid;
      out.push({ fixtureId: String(f.fixtureId), teamId: tid, teamName: String(team.name ?? tid), opponent: oppName.get(String(home ? f.awayTeamId : f.homeTeamId)) ?? "Opponent", home, start: String(f.scheduledStart), venue: f.venueName ?? null, when: whenText(n), outlook: o, note: lineupNote(o, n), away, asked: !!rsvp });
    }
  }
  return out;
}

/** Asks the squad "can you play?" through the usual request (email and in-app, players and a child's guardians). If one was already sent for this match, nudges those who haven't answered. */
export async function askSquad(db: Db, clubId: string, fixtureId: string, teamId: string, by: { id: string; name: string }, now: Date = new Date()): Promise<{ ok: true; told: number; reminded: boolean } | { ok: false; status: number; error: string }> {
  const team = (await db.collection("teams").findOne({ teamId, clubId })) as Doc | null;
  if (!team) return { ok: false, status: 404, error: "Team not found in this club." };
  const f = (await db.collection("league_fixtures").findOne({ fixtureId, $or: [{ homeTeamId: teamId }, { awayTeamId: teamId }] })) as Doc | null;
  if (!f || !f.scheduledStart) return { ok: false, status: 404, error: "Match not found for this team." };
  const day = dayInZone(String(f.scheduledStart));
  if (!day || day < todayInZone(now)) return { ok: false, status: 400, error: "That match has already been played." };
  const existing = await rsvpForFixture(db, { fixtureId, teamId, matchDay: day });
  if (existing) return { ok: true, told: await remindNow(db, existing.requestId, now), reminded: true };
  const opp = String((String(f.homeTeamId) === teamId ? f.awayTeamId : f.homeTeamId) ?? "");
  const oppDoc = opp ? ((await db.collection("teams").findOne({ teamId: opp }, { projection: { name: 1 } })) as Doc | null) : null;
  const title = `${f.round ? `Round ${f.round} ` : ""}v ${oppDoc?.name ?? "opponent"}`.trim();
  const { requestId, invited } = await createRequest(db, { title, matchDate: day, startsAt: new Date(String(f.scheduledStart)).toISOString(), ...(f.venueName ? { venue: String(f.venueName) } : {}), fixtureId, squadSize: null }, { teamId, clubId, name: String(team.name ?? teamId) }, by, now);
  if (invited === 0) return { ok: false, status: 400, error: "This team has no players on its roster yet." };
  return { ok: true, told: await sendFirstAsk(db, requestId), reminded: false };
}
