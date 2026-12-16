// POST /api/admin/associations/[associationId]/season-rollover/age-moves   { fromSeason: "2026", apply?: boolean }
// Works out, for each player on last season's age teams, which next-season team they belong in once the new season's ages
// apply (Under 14 players who turn 15 go to Under 16, and so on). Without apply it only returns the plan. With apply it adds
// each player to the next-season team the plan named (created earlier by the competitions rollover); nobody is removed from
// last season's teams, anyone already on the team is skipped, and players with no matching team are listed, not placed.
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { nextSeason } from "@/lib/season/rollover";
import { ageGroupFromName, groupLadder, planAgeMove, type AgeMove } from "@/lib/season/ageMoves";
import { calculateTeamStatistics } from "@/lib/validation/team-validation";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Ctx = { params: Promise<{ associationId: string }> };

async function POST_handler(request: NextRequest, { params }: Ctx) {
  const denied = await areaGuard("competitions", "POST");
  if (denied) return denied;
  const auth = await requirePermission(request, "competitions.manage");
  if (auth.response) return auth.response;
  const { associationId } = await params;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;

  const b = (await request.json().catch(() => ({}))) as Doc;
  const from = String(b.fromSeason ?? "").trim();
  const to = nextSeason(from);
  if (!to) return NextResponse.json({ error: "Give the season to move from as a four-digit year" }, { status: 400 });
  const apply = b.apply === true;
  const db = (await clientPromise).db(dbName());

  const scs = (await db.collection("season_competitions").find({ owningAssociationId: associationId, season: { $in: [from, to] } }).toArray()) as Doc[];
  const compNames = new Map((await db.collection("competitions").find({ competitionId: { $in: scs.map((s) => s.competitionId) } }).project({ competitionId: 1, name: 1 }).toArray()).map((c) => [String(c.competitionId), String(c.name ?? "")]));
  const scName = (sc: Doc | undefined) => String(sc?.displayName || sc?.competitionName || compNames.get(String(sc?.competitionId)) || "");
  const byId = new Map(scs.map((s) => [String(s.seasonCompetitionId), s]));
  const fromIds = scs.filter((s) => String(s.season) === from).map((s) => String(s.seasonCompetitionId));
  const toIds = scs.filter((s) => String(s.season) === to).map((s) => String(s.seasonCompetitionId));

  const groupOf = (t: Doc) => ageGroupFromName(t.name, t.displayName, scName(byId.get(String(t.seasonCompetitionId))));
  const fromTeams = (await db.collection("teams").find({ seasonCompetitionId: { $in: fromIds }, status: { $ne: "archived" } }).toArray()) as Doc[];
  const toTeams = (await db.collection("teams").find({ seasonCompetitionId: { $in: toIds }, status: { $ne: "archived" } }).toArray()) as Doc[];
  const ladder = groupLadder(fromTeams.map(groupOf).filter((g): g is string => !!g));

  const memberIds = [...new Set(fromTeams.flatMap((t) => ((t.roster ?? []) as Doc[]).filter((r) => r.registrationType === "registered" && r.status !== "inactive").map((r) => String(r.memberId))))];
  const members = new Map(((await db.collection("members").find({ memberId: { $in: memberIds } }).project({ memberId: 1, clubId: 1, "personalInfo.firstName": 1, "personalInfo.lastName": 1, "personalInfo.dateOfBirth": 1, "personalInfo.gender": 1 }).toArray()) as Doc[]).map((m) => [String(m.memberId), m]));

  // The next-season team for a club, group and gender; a rolled-over team of the same lineage when the player stays.
  const targetTeam = (t: Doc, group: string, stays: boolean): Doc | undefined => {
    if (stays) return toTeams.find((x) => String(x.canonicalTeamId ?? "") === String(t.canonicalTeamId ?? t.teamId));
    const sameClub = toTeams.filter((x) => String(x.clubId) === String(t.clubId) && groupOf(x) === group);
    return sameClub.find((x) => (x.gender ?? "mixed") === (t.gender ?? "mixed")) ?? sameClub.find((x) => x.gender === "mixed" || !x.gender);
  };

  type Row = { memberId: string; name: string; fromTeamId: string; fromTeam: string; clubId: string; move: AgeMove; toTeamId: string | null; toTeam: string | null; roster: Doc };
  const rows: Row[] = [];
  for (const t of fromTeams) {
    const g = groupOf(t);
    if (!g) continue;
    for (const r of (t.roster ?? []) as Doc[]) {
      if (r.registrationType !== "registered" || r.status === "inactive") continue;
      const m = members.get(String(r.memberId));
      if (!m) continue;
      const move = planAgeMove(m.personalInfo?.dateOfBirth, g, Number(to), ladder);
      if (move.kind === "not-covered") continue;
      const target = move.toGroup ? targetTeam(t, move.toGroup, move.kind === "stays") : undefined;
      rows.push({ memberId: String(m.memberId), name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim(), fromTeamId: String(t.teamId), fromTeam: String(t.displayName ?? t.name), clubId: String(t.clubId), move, toTeamId: target ? String(target.teamId) : null, toTeam: target ? String(target.displayName ?? target.name) : null, roster: r });
    }
  }

  let placed = 0, alreadyThere = 0;
  if (apply) {
    for (const row of rows) {
      if (!row.toTeamId) continue;
      const team = toTeams.find((x) => String(x.teamId) === row.toTeamId) as Doc;
      if (((team.roster ?? []) as Doc[]).some((x) => String(x.memberId) === row.memberId)) { alreadyThere++; continue; }
      const entry = { memberId: row.memberId, roleId: row.roster.roleId, roleCategory: row.roster.roleCategory, registrationType: "registered", position: row.roster.position, jerseyNumber: row.roster.jerseyNumber, status: "active", joinedDate: new Date(), notes: `Age move from ${row.fromTeam}` };
      team.roster = [...((team.roster ?? []) as Doc[]), entry];
      await db.collection("teams").updateOne({ teamId: row.toTeamId }, { $push: { roster: entry }, $set: { statistics: calculateTeamStatistics(team.roster), updatedAt: new Date() } } as never);
      await db.collection("members").updateOne({ memberId: row.memberId }, { $push: { teamRegistrations: { teamId: row.toTeamId, clubId: team.clubId, teamName: team.name, ageCategory: team.ageCategory, divisionLevel: team.division?.level ?? 1, roleId: row.roster.roleId, registrationType: "registered", position: row.roster.position, jerseyNumber: row.roster.jerseyNumber, isCaptain: false, isViceCaptain: false, status: "active", season: to, joinedDate: new Date() } }, $set: { updatedAt: new Date() } } as never);
      placed++;
    }
  }

  const count = (k: string) => rows.filter((r) => r.move.kind === k).length;
  return NextResponse.json({
    fromSeason: from, toSeason: to, applied: apply, ladder, placed, alreadyThere,
    counts: { stays: count("stays"), moves: count("moves"), agesOut: count("ages-out"), tooYoung: count("too-young"), noDate: count("no-date"), noTeam: rows.filter((r) => r.move.toGroup && !r.toTeamId).length },
    notReady: !toIds.length ? "Roll the competitions over first, so next season's teams exist." : null,
    players: rows.slice(0, 500).map(({ roster, ...r }) => { void roster; return r; }),
  });
}

export const POST = auditedRoute(POST_handler);
