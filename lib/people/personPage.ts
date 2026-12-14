// lib/people/personPage.ts — everything public about one person, grouped by what they did: played, coached, managed,
// umpired, technical official. Each role is a pill on the person's page with its own seasons and matches. Built from the
// player/staff side (team sheets) and the official side (match appointments), and only for people who are already
// findable on the site or who have a published appointment.
import { hasBio, loadRepHistory, loadPersonStats, hasStats, type RepEntry, type PersonStats } from "@/lib/people/repHistory";
import type { Db } from "mongodb";
import { memberPublicName } from "@/lib/data/matchPlayers";
import { loadOfficialProfile, type OfficialMatch } from "@/lib/data/publicOfficial";
import { loadPersonProfile, type ProfileGame } from "@/lib/search/personProfile";

type Doc = Record<string, unknown>;

export interface PersonMatch { fixtureId: string; date: string | null; season: string; competition: string; round: number | null; title: string; score: string | null; detail: string | null }
export interface PersonSeasonRow { season: string; competition: string; team: string | null; matches: number }
export interface PersonRole { key: string; label: string; total: number; seasons: PersonSeasonRow[]; matches: PersonMatch[] }
export interface PersonTeamRow { season: string; level: "Club" | "Representative"; team: string; competition: string; role: string; matches: number }
export interface PersonPageData { photo?: string; memberId: string; name: string; hasPlayerPage: boolean; years: string[]; roles: PersonRole[]; teams: PersonTeamRow[]; rep: RepEntry[]; stats: PersonStats | null }

/** Pure: every team at every level, newest season first: club teams from the roles, then representative selections. */
export function buildTeamHistory(roles: PersonRole[], rep: RepEntry[]): PersonTeamRow[] {
  const rows: PersonTeamRow[] = [];
  for (const r of roles) for (const s of r.seasons) rows.push({ season: s.season, level: "Club", team: s.team ?? "", competition: s.competition, role: r.label, matches: s.matches });
  for (const e of rep) rows.push({ season: e.season, level: "Representative", team: [e.level, e.ageGroup, e.team].filter(Boolean).join(" · "), competition: e.reserve ? "Reserve" : "Selected", role: "Player", matches: 0 });
  return rows.sort((a, b) => b.season.localeCompare(a.season) || a.level.localeCompare(b.level));
}

const ROLE_ORDER = ["player", "coach", "manager", "umpire", "technical"];
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "staff";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function finish(key: string, label: string, matches: PersonMatch[], rows: Map<string, PersonSeasonRow>): PersonRole {
  matches.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  const seasons = [...rows.values()].sort((a, b) => b.season.localeCompare(a.season) || a.competition.localeCompare(b.competition));
  return { key, label, total: matches.length, seasons, matches };
}

/** Pure: team-sheet games and official appointments into one pill per role held. */
export function buildRoles(games: ProfileGame[], official: OfficialMatch[]): PersonRole[] {
  const acc = new Map<string, { label: string; matches: PersonMatch[]; rows: Map<string, PersonSeasonRow> }>();
  const add = (key: string, label: string, m: PersonMatch, team: string | null) => {
    const a = acc.get(key) ?? { label, matches: [] as PersonMatch[], rows: new Map<string, PersonSeasonRow>() };
    a.matches.push(m);
    const rk = `${m.season}|${m.competition}|${team ?? ""}`;
    const row = a.rows.get(rk) ?? { season: m.season, competition: m.competition, team, matches: 0 };
    row.matches++; a.rows.set(rk, row); acc.set(key, a);
  };
  for (const g of games) {
    const isPlayer = g.role === "Player";
    const key = isPlayer ? "player" : slug(g.role);
    add(key, isPlayer ? "Player" : cap(g.role.toLowerCase()), { fixtureId: g.fixtureId, date: g.date, season: g.season, competition: g.competition, round: g.round, title: `${g.team} v ${g.opponent}`, score: g.score, detail: g.venue }, g.team);
  }
  for (const m of official) {
    const key = m.group === "umpire" ? "umpire" : "technical";
    add(key, m.group === "umpire" ? "Umpire" : "Technical official", { fixtureId: m.fixtureId, date: m.dateTime, season: m.season, competition: m.competitionName, round: m.round, title: `${m.home} v ${m.away}`, score: m.homeScore != null && m.awayScore != null ? `${m.homeScore}–${m.awayScore}` : null, detail: m.role }, null);
  }
  const rank = (k: string) => { const i = ROLE_ORDER.indexOf(k); return i < 0 ? ROLE_ORDER.length : i; };
  return [...acc].sort((a, b) => rank(a[0]) - rank(b[0]) || a[1].label.localeCompare(b[1].label)).map(([key, v]) => finish(key, v.label, v.matches, v.rows));
}

export async function loadPersonPage(db: Db, memberId: string, allowedClubIds: string[] | null): Promise<PersonPageData | null> {
  const id = memberId.trim(); if (!id || id.length > 80) return null;
  const [player, official] = await Promise.all([loadPersonProfile(db, id, allowedClubIds, 2000), loadOfficialProfile(db, id)]);
  // A person picked for a representative team (and not a child, unknown age or protected) has a page even with no club matches.
  const access = await hasBio(db, id);
  const namable = access.bio;
  const rep = namable ? await loadRepHistory(db, id) : [];
  if (!player && !official && !rep.length) return null;
  let name = player?.name ?? official?.name ?? "";
  if (!name) { const m = (await db.collection("members").findOne({ memberId: id }, { projection: { personalInfo: 1 } })) as Doc | null; name = memberPublicName(m as never, ""); }
  if (!name) return null;
  const roles = buildRoles(player?.games ?? [], official?.allMatches ?? []);
  const years = [...new Set(roles.flatMap((r) => r.matches.map((m) => m.season)).filter(Boolean))].sort().reverse();
  const stats = namable ? await loadPersonStats(db, id) : null;
  const allYears = [...new Set([...years, ...rep.map((r) => r.season)].filter(Boolean))].sort().reverse();
  return { photo: access.photo, memberId: id, name, hasPlayerPage: !!player?.hasPlayerPage, years: allYears, roles, teams: buildTeamHistory(roles, rep), rep, stats: stats && (hasStats(stats.thisYear) || hasStats(stats.allTime)) ? stats : null };
}
