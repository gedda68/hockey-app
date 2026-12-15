/**
 * Umpire mentor reports, for the signed-in member.
 * GET ?view=received            the handed-in mentor reports about me as an umpire
 * GET ?view=matches             (mentors) recent matches in my associations, with who I've assessed
 * GET ?fixtureId=               (mentors) one match: its umpires and any report I've started on each
 * PUT                           (mentors) save a draft or hand in a report on one umpire of a match
 */

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { ZodError } from "zod";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { umpireIdKeysFromRegister } from "@/lib/member/umpireSelfService";
import { resolveUmpireDisplayMap } from "@/lib/officiating/resolveUmpireDisplay";
import { MENTOR_REPORTS_COLLECTION, MentorReportBodySchema, mentorReportProblem } from "@/lib/officiating/mentorReport";

const REG = "association_official_register";
const DAYS = 60;

async function whoAmI(db: Db, memberId: string) {
  const rows = await db.collection(REG).find({ memberId, isActive: { $ne: false } }).project({ umpireNumber: 1, isMentor: 1, associationId: 1, displayName: 1 }).toArray();
  return {
    keys: umpireIdKeysFromRegister(memberId, rows),
    mentorOf: rows.filter((r) => r.isMentor === true).map((r) => String(r.associationId)),
    name: String(rows[0]?.displayName ?? ""),
  };
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  const memberId = session?.memberId?.trim();
  if (!session || !memberId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = (await clientPromise).db();
  const me = await whoAmI(db, memberId);
  const sp = new URL(request.url).searchParams;
  const col = db.collection(MENTOR_REPORTS_COLLECTION);

  if (sp.get("view") === "received") {
    const reports = await col.find({ umpireId: { $in: [...me.keys] }, status: "submitted" }, { projection: { _id: 0, mentorMemberId: 0 } }).sort({ submittedAt: -1 }).limit(50).toArray();
    return NextResponse.json({ reports });
  }

  if (me.mentorOf.length === 0) return NextResponse.json({ isMentor: false, matches: [] });
  const fixtureId = sp.get("fixtureId")?.trim() || null;
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const q: Record<string, unknown> = fixtureId
    ? { fixtureId, owningAssociationId: { $in: me.mentorOf } }
    : { owningAssociationId: { $in: me.mentorOf }, scheduledStart: { $gte: since, $lte: new Date().toISOString() }, "umpires.0": { $exists: true } };
  const fixtures = await db.collection("league_fixtures").find(q).project({ fixtureId: 1, seasonCompetitionId: 1, owningAssociationId: 1, round: 1, scheduledStart: 1, venueName: 1, umpires: 1 }).sort({ scheduledStart: -1 }).limit(fixtureId ? 1 : 60).toArray();
  const mine = await col.find({ mentorMemberId: memberId, fixtureId: { $in: fixtures.map((f) => String(f.fixtureId)) } }, { projection: { _id: 0 } }).toArray();
  const out = [];
  for (const f of fixtures) {
    const slots = ((f.umpires as { umpireId?: string; umpireType?: string; isStandby?: boolean; allocationStatus?: string }[]) ?? []).filter((s) => s?.umpireId && !s.isStandby && s.allocationStatus !== "declined" && !me.keys.has(String(s.umpireId)));
    const names = await resolveUmpireDisplayMap(db, String(f.owningAssociationId), slots.map((s) => String(s.umpireId)));
    out.push({
      fixtureId: String(f.fixtureId), seasonCompetitionId: String(f.seasonCompetitionId), round: f.round ?? null, scheduledStart: f.scheduledStart ?? null, venueName: f.venueName ?? null,
      umpires: slots.map((s) => {
        const r = mine.find((x) => String(x.fixtureId) === String(f.fixtureId) && String(x.umpireId) === String(s.umpireId));
        return { umpireId: String(s.umpireId), name: names.get(String(s.umpireId))?.displayName ?? String(s.umpireId), role: String(s.umpireType ?? ""), status: (r?.status as string | undefined) ?? "none", report: fixtureId ? r ?? null : undefined };
      }),
    });
  }
  return NextResponse.json({ isMentor: true, matches: out });
}

async function PUT_handler(request: NextRequest) {
  const session = await getSession();
  const memberId = session?.memberId?.trim();
  if (!session || !memberId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body;
  try { body = MentorReportBodySchema.parse(await request.json()); }
  catch (e) { return NextResponse.json(e instanceof ZodError ? { error: "Check the report and try again.", details: e.flatten() } : { error: "Invalid JSON" }, { status: 400 }); }

  const db = (await clientPromise).db();
  const me = await whoAmI(db, memberId);
  const fixture = await db.collection("league_fixtures").findOne({ fixtureId: body.fixtureId, seasonCompetitionId: body.seasonCompetitionId });
  if (!fixture) return NextResponse.json({ error: "Match not found" }, { status: 404 });
  const assoc = String(fixture.owningAssociationId ?? "");
  if (!me.mentorOf.includes(assoc)) return NextResponse.json({ error: "You aren't a mentor for this association." }, { status: 403 });
  if (me.keys.has(body.umpireId)) return NextResponse.json({ error: "You can't write a mentor report on yourself." }, { status: 400 });
  const slot = ((fixture.umpires as { umpireId?: string; umpireType?: string }[]) ?? []).find((s) => String(s?.umpireId) === body.umpireId);
  if (!slot) return NextResponse.json({ error: "That umpire wasn't appointed to this match." }, { status: 400 });
  if (body.submit) {
    const problem = mentorReportProblem(body);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  }
  const now = new Date().toISOString();
  const existing = await db.collection(MENTOR_REPORTS_COLLECTION).findOne({ fixtureId: body.fixtureId, umpireId: body.umpireId, mentorMemberId: memberId });
  const names = await resolveUmpireDisplayMap(db, assoc, [body.umpireId]);
  const { submit, ...fields } = body;
  await db.collection(MENTOR_REPORTS_COLLECTION).updateOne(
    { fixtureId: body.fixtureId, umpireId: body.umpireId, mentorMemberId: memberId },
    { $set: { ...fields, owningAssociationId: assoc, mentorName: me.name || "Mentor", umpireName: names.get(body.umpireId)?.displayName ?? body.umpireId, role: String(slot.umpireType ?? ""), round: fixture.round ?? null, scheduledStart: fixture.scheduledStart ?? null, status: submit ? "submitted" : "draft", submittedAt: submit ? (existing?.submittedAt ?? now) : null, updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true },
  );
  return NextResponse.json({ ok: true, status: submit ? "submitted" : "draft" });
}
export const PUT = auditedRoute(PUT_handler);
