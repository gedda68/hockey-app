// lib/access/scopingCheck.ts
// Checks that data is filed under the right association, so one association's site and admin can only ever show
// its own competitions, clubs and teams. Pure: give it the records, get back the problems. Used by
// scripts/check-scoping.ts against a live database.

export type AssocRec = { associationId: string; parentAssociationId?: string | null; active?: boolean; status?: string };
export type ClubRec = { id: string; name?: string; associationId?: string | null; parentAssociationId?: string | null; active?: boolean };
export type TeamRec = { teamId: string; clubId?: string | null; owningAssociationId?: string | null };
export type CompRec = { seasonCompetitionId: string; owningAssociationId?: string | null; name?: string };
export type FixtureRec = { fixtureId: string; seasonCompetitionId: string; owningAssociationId?: string | null; homeTeamId?: string; awayTeamId?: string };
export type RosterRec = { id?: string; ageGroup?: string; associationId?: string | null };

/** "problem" fails the check. "notice" is worth a look but isn't wrong, such as a visiting team in another association's competition. */
export type Problem = { code: string; where: string; detail: string; severity?: "problem" | "notice" };

const inactive = (a: { active?: boolean; status?: string }) => a.active === false || a.status === "inactive" || a.status === "archived";

/** Association ids at and below `root` (inclusive). */
export function subtree(root: string, assocs: AssocRec[]): Set<string> {
  const out = new Set([root]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const a of assocs) if (a.parentAssociationId && out.has(a.parentAssociationId) && !out.has(a.associationId)) { out.add(a.associationId); grew = true; }
  }
  return out;
}

export function findScopeProblems(d: { associations: AssocRec[]; clubs: ClubRec[]; teams: TeamRec[]; comps: CompRec[]; fixtures: FixtureRec[]; rosters: RosterRec[] }): Problem[] {
  const out: Problem[] = [];
  const assocIds = new Set(d.associations.map((a) => a.associationId));
  const clubById = new Map(d.clubs.map((c) => [c.id, c]));
  const teamById = new Map(d.teams.map((t) => [t.teamId, t]));
  const compOwner = new Map(d.comps.map((c) => [c.seasonCompetitionId, c.owningAssociationId ?? null]));
  const clubAssoc = (c: ClubRec | undefined) => (c?.parentAssociationId || c?.associationId || null) ?? null;

  for (const c of d.clubs) {
    const a = clubAssoc(c);
    if (!a) out.push({ code: "club-no-association", where: `club ${c.id}`, detail: `${c.name ?? c.id} belongs to no association` });
    else if (!assocIds.has(a)) out.push({ code: "club-unknown-association", where: `club ${c.id}`, detail: `${c.name ?? c.id} points at "${a}", which does not exist` });
    else if (c.active !== false && inactive(d.associations.find((x) => x.associationId === a)!)) out.push({ code: "active-club-in-inactive-association", where: `club ${c.id}`, detail: `${c.name ?? c.id} is active but ${a} is deactivated` });
  }
  for (const c of d.comps) {
    if (!c.owningAssociationId) out.push({ code: "competition-no-owner", where: `competition ${c.seasonCompetitionId}`, detail: `${c.name ?? c.seasonCompetitionId} has no owning association, so it could show on every site` });
    else if (!assocIds.has(c.owningAssociationId)) out.push({ code: "competition-unknown-owner", where: `competition ${c.seasonCompetitionId}`, detail: `owner "${c.owningAssociationId}" does not exist` });
  }
  for (const f of d.fixtures) {
    const owner = compOwner.get(f.seasonCompetitionId);
    if (owner === undefined) out.push({ code: "fixture-orphan", where: `fixture ${f.fixtureId}`, detail: `its competition ${f.seasonCompetitionId} does not exist` });
    else if (f.owningAssociationId && owner && f.owningAssociationId !== owner) out.push({ code: "fixture-owner-mismatch", where: `fixture ${f.fixtureId}`, detail: `fixture owned by ${f.owningAssociationId} but its competition by ${owner}` });
    const root = f.owningAssociationId || owner;
    if (!root) continue;
    const allowed = subtree(root, d.associations);
    for (const tid of [f.homeTeamId, f.awayTeamId]) {
      if (!tid) continue;
      const t = teamById.get(tid);
      if (!t) continue;
      const a = t.owningAssociationId || clubAssoc(t.clubId ? clubById.get(t.clubId) : undefined);
      if (a && !allowed.has(a)) out.push({ code: "fixture-foreign-team", severity: "notice", where: `fixture ${f.fixtureId}`, detail: `team ${tid} belongs to ${a}, outside ${root}`, team: tid, from: a, into: root } as Problem);
    }
  }
  for (const r of d.rosters) if (!r.associationId) out.push({ code: "roster-no-association", where: `roster ${r.id ?? r.ageGroup ?? "?"}`, detail: "representative roster with no association (run npm run scope:rosters)" });
  return out;
}

/** The ids on a public listing that should not be there: not in the allowed set. */
export function leaks(listed: string[], allowed: Set<string>): string[] {
  return [...new Set(listed.filter((id) => !allowed.has(id)))];
}

/** Visiting teams, one entry per team and competition owner, with how many fixtures they play there. */
export function guestTeamSummary(problems: Problem[]): { team: string; from: string; into: string; fixtures: number }[] {
  const by = new Map<string, { team: string; from: string; into: string; fixtures: number }>();
  for (const p of problems) {
    const x = p as Problem & { team?: string; from?: string; into?: string };
    if (p.code !== "fixture-foreign-team" || !x.team) continue;
    const k = `${x.team}|${x.into}`;
    const cur = by.get(k) ?? { team: x.team, from: String(x.from), into: String(x.into), fixtures: 0 };
    cur.fixtures++;
    by.set(k, cur);
  }
  return [...by.values()].sort((a, b) => b.fixtures - a.fixtures);
}
