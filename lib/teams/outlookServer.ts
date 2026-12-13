// lib/teams/outlookServer.ts — a club's upcoming matches with, for each, who is away and whether the squad is named; and a reminder to the squad.
import type { Db } from "mongodb";
import { guardianIdsFor, isMinor } from "@/lib/access/guardians";
import { dayInZone } from "@/lib/member/availability";
import { unavailableOnDay } from "@/lib/member/availabilityLookup";
import { notifyMember } from "@/lib/exemptions/notify";
import { activeRosterMemberIds } from "@/lib/officiating/umpireCoiAndAvailability";
import { assess, daysUntil, lineupNote, whenText, type Outlook } from "@/lib/teams/squadStatus";
import { FIXTURE_LINEUPS_COLLECTION } from "@/lib/db/schemas/fixtureLineup.schema";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface MatchOutlook {
  fixtureId: string; teamId: string; teamName: string; opponent: string; home: boolean; start: string; venue: string | null;
  when: string; outlook: Outlook; note: string | null; away: { memberId: string; name: string; note?: string }[];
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
      const away = squad.filter((id) => gone.has(id)).map((id) => ({ memberId: id, name: personName.get(id) ?? id, ...(gone.get(id)?.note ? { note: gone.get(id)!.note } : {}) }));
      const o = assess({ squad: squad.length, away: away.length, named: named.get(`${f.fixtureId}|${tid}`) ?? 0 });
      const n = daysUntil(day, today);
      const home = String(f.homeTeamId) === tid;
      out.push({ fixtureId: String(f.fixtureId), teamId: tid, teamName: String(team.name ?? tid), opponent: oppName.get(String(home ? f.awayTeamId : f.homeTeamId)) ?? "Opponent", home, start: String(f.scheduledStart), venue: f.venueName ?? null, when: whenText(n), outlook: o, note: lineupNote(o, n), away });
    }
  }
  return out;
}

/** Asks each player (and a child's guardians) to say if they can't play. Returns how many people were told. */
export async function remindSquad(db: Db, clubId: string, fixtureId: string, teamId: string, label: string): Promise<{ ok: true; told: number } | { ok: false; status: number; error: string }> {
  const team = (await db.collection("teams").findOne({ teamId, clubId })) as Doc | null;
  if (!team) return { ok: false, status: 404, error: "Team not found in this club." };
  const f = (await db.collection("league_fixtures").findOne({ fixtureId, $or: [{ homeTeamId: teamId }, { awayTeamId: teamId }] })) as Doc | null;
  if (!f) return { ok: false, status: 404, error: "Match not found for this team." };
  const ids = [...activeRosterMemberIds(team)];
  const members = ids.length ? ((await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1, family: 1, relationships: 1 } }).toArray()) as Doc[]) : [];
  const who = new Set<string>();
  for (const m of members) {
    who.add(String(m.memberId));
    if (isMinor(m.personalInfo?.dateOfBirth)) for (const g of await guardianIdsFor(db, m)) who.add(g);
  }
  const day = dayInZone(String(f.scheduledStart)) ?? "";
  let told = 0;
  for (const id of who) {
    await notifyMember(db, id, { key: `${fixtureId}:${teamId}:${day}`, type: "availability-reminder", title: "Can you play this week?", message: `${label}. If you can't make it, please mark yourself away so the manager can plan.`, link: "/admin/my-availability" });
    told++;
  }
  return { ok: true, told };
}
