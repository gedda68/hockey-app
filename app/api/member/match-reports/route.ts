/**
 * GET /api/member/match-reports?fixtureId=   the signed-in umpire's matches with the state of their report (or one match's saved report)
 * PUT /api/member/match-reports              save a draft or hand in the report for a match the member umpired
 */

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { ZodError } from "zod";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { flattenAssignmentsFromFixtures, umpireIdKeysFromRegister } from "@/lib/member/umpireSelfService";
import { MATCH_REPORTS_COLLECTION, MatchReportBodySchema, reportProblem, reportState } from "@/lib/officiating/matchReport";

const idKeys = async (db: Db, memberId: string) => umpireIdKeysFromRegister(memberId, await db.collection("association_official_register").find({ memberId: memberId.trim(), isActive: { $ne: false } }).project({ umpireNumber: 1 }).toArray());

export async function GET(request: NextRequest) {
  const session = await getSession();
  const memberId = session?.memberId?.trim();
  if (!session || !memberId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = (await clientPromise).db();
  const ids = [...(await idKeys(db, memberId))];
  const fixtureId = new URL(request.url).searchParams.get("fixtureId")?.trim() || null;

  const fixtures = await db.collection("league_fixtures").find({ ...(fixtureId ? { fixtureId } : {}), umpires: { $elemMatch: { umpireId: { $in: ids } } } })
    .project({ fixtureId: 1, seasonCompetitionId: 1, owningAssociationId: 1, round: 1, scheduledStart: 1, venueName: 1, status: 1, umpires: 1, homeTeamId: 1, awayTeamId: 1 }).sort({ scheduledStart: -1 }).limit(100).toArray();
  const reports = await db.collection(MATCH_REPORTS_COLLECTION).find({ authorMemberId: memberId, fixtureId: { $in: fixtures.map((f) => String(f.fixtureId)) } }, { projection: { _id: 0 } }).toArray();
  const byFixture = new Map(reports.map((r) => [String(r.fixtureId), r]));

  const mine = flattenAssignmentsFromFixtures(fixtures, new Set(ids)).filter((a) => !a.isStandby && a.allocationStatus !== "declined");
  const seen = new Set<string>();
  const rows = mine.filter((a) => (seen.has(a.fixtureId) ? false : (seen.add(a.fixtureId), true))).map((a) => {
    const report = byFixture.get(a.fixtureId) ?? null;
    return { ...a, state: reportState({ scheduledStart: a.scheduledStart, report }), report: fixtureId ? report : undefined };
  });
  if (fixtureId) {
    const f = fixtures[0];
    const teamIds = f ? [String(f.homeTeamId ?? ""), String(f.awayTeamId ?? "")].filter(Boolean) : [];
    const teams = teamIds.length ? await db.collection("teams").find({ teamId: { $in: teamIds } }).project({ teamId: 1, name: 1, displayName: 1 }).toArray() : [];
    const label = (id: string) => { const t = teams.find((x) => String(x.teamId) === id); return String(t?.displayName ?? t?.name ?? id); };
    return NextResponse.json({ matches: rows, teams: teamIds.map((id) => ({ teamId: id, name: label(id) })) });
  }
  return NextResponse.json({ matches: rows });
}

async function PUT_handler(request: NextRequest) {
  const session = await getSession();
  const memberId = session?.memberId?.trim();
  if (!session || !memberId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body;
  try { body = MatchReportBodySchema.parse(await request.json()); }
  catch (e) { return NextResponse.json(e instanceof ZodError ? { error: "Check the report and try again.", details: e.flatten() } : { error: "Invalid JSON" }, { status: 400 }); }

  const db = (await clientPromise).db();
  const fixture = await db.collection("league_fixtures").findOne({ fixtureId: body.fixtureId, seasonCompetitionId: body.seasonCompetitionId });
  if (!fixture) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  const ids = await idKeys(db, memberId);
  const slot = ((fixture.umpires as { umpireId?: string; umpireType?: string; isStandby?: boolean }[] | undefined) ?? []).find((s) => s?.umpireId && ids.has(String(s.umpireId)));
  if (!slot) return NextResponse.json({ error: "You weren't appointed to this match." }, { status: 403 });

  if (body.submit) {
    const problem = reportProblem(body);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  }
  const existing = await db.collection(MATCH_REPORTS_COLLECTION).findOne({ fixtureId: body.fixtureId, authorMemberId: memberId });
  const now = new Date().toISOString();
  const { submit, ...fields } = body;
  const doc = {
    ...fields,
    owningAssociationId: String(fixture.owningAssociationId ?? ""),
    authorMemberId: memberId,
    authorUmpireId: String(slot.umpireId),
    role: String(slot.umpireType ?? "Umpire"),
    status: submit ? "submitted" : "draft",
    submittedAt: submit ? (existing?.submittedAt ?? now) : null,
    updatedAt: now,
  };
  await db.collection(MATCH_REPORTS_COLLECTION).updateOne({ fixtureId: body.fixtureId, authorMemberId: memberId }, { $set: doc, $setOnInsert: { reportId: `mr-${body.fixtureId}-${memberId}`, createdAt: now } }, { upsert: true });
  return NextResponse.json({ ok: true, status: doc.status });
}
export const PUT = auditedRoute(PUT_handler);
