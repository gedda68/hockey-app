// PATCH .../fixtures/[fixtureId]/attendance   { umpireId, umpireType?, attendance: "attended" | "no_show" | null }
// The association confirms who actually turned up. A no-show is not paid; marking someone as attended on a completed
// match makes sure they have a pay line.

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import clientPromise from "@/lib/mongodb";
import { requireAuth, requireResourceAccess } from "@/lib/auth/middleware";
import { canManageUmpirePaymentLines } from "@/lib/auth/umpirePaymentAccess";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { createPayLinesForFixture } from "@/lib/officiating/autoPayLines";

type Params = { params: Promise<{ seasonCompetitionId: string; fixtureId: string }> };
const Body = z.object({ umpireId: z.string().min(1), umpireType: z.string().min(1).optional(), attendance: z.enum(["attended", "no_show"]).nullable() });

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("fees", "PATCH");
  if (denied) return denied;
  const { user, response } = await requireAuth(request);
  if (response) return response;
  if (!canManageUmpirePaymentLines(user)) return NextResponse.json({ error: "Forbidden - association.fees required" }, { status: 403 });
  try {
    const { seasonCompetitionId, fixtureId } = await params;
    const body = Body.parse(await request.json());
    const db = (await clientPromise).db(dbName());
    const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId });
    if (!sc) return NextResponse.json({ error: "Season competition not found" }, { status: 404 });
    const scope = await requireResourceAccess(request, "association", String(sc.owningAssociationId ?? ""));
    if (scope.response) return scope.response;
    const fixture = await db.collection("league_fixtures").findOne({ fixtureId, seasonCompetitionId });
    if (!fixture) return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
    const slots = (fixture.umpires as { umpireId?: string; umpireType?: string }[] | undefined) ?? [];
    const idx = slots.findIndex((s) => s.umpireId === body.umpireId && (!body.umpireType || s.umpireType === body.umpireType));
    if (idx < 0) return NextResponse.json({ error: "That person is not on this match." }, { status: 404 });
    const now = new Date().toISOString();
    await db.collection("league_fixtures").updateOne({ fixtureId, seasonCompetitionId }, body.attendance
      ? { $set: { [`umpires.${idx}.attendance`]: body.attendance, [`umpires.${idx}.attendanceAt`]: now, [`umpires.${idx}.attendanceBy`]: user.userId } }
      : { $unset: { [`umpires.${idx}.attendance`]: "", [`umpires.${idx}.attendanceAt`]: "", [`umpires.${idx}.attendanceBy`]: "" } });

    let removed = 0, created = 0;
    if (body.attendance === "no_show") {
      // Not paid: drop a line that hasn't been approved yet. Approved or paid lines are left for a person to deal with.
      removed = (await db.collection("umpire_match_payment_lines").deleteMany({ fixtureId, umpireId: body.umpireId, ...(body.umpireType ? { umpireType: body.umpireType } : {}), status: "pending" })).deletedCount;
    } else if (fixture.status === "completed") {
      const fresh = await db.collection("league_fixtures").findOne({ fixtureId, seasonCompetitionId });
      if (fresh) created = (await createPayLinesForFixture(db, fresh as Record<string, unknown>, user.userId)).created;
    }
    return NextResponse.json({ ok: true, attendance: body.attendance, removedPendingLines: removed, createdLines: created });
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ error: "Validation error", details: e.flatten() }, { status: 400 });
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
export const PATCH = auditedRoute(PATCH_handler);
