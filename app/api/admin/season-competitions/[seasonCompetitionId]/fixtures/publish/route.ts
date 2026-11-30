// POST /api/admin/season-competitions/[seasonCompetitionId]/fixtures/publish
// Body: { published: boolean, round?: number }. Publishes or unpublishes every match of the competition (or one round).

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { setFixturesPublished, blockingClashes, cleanOverrideReason } from "@/lib/competitions/publishing";
import { checkCompetition } from "@/lib/draw/service";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";

type Params = { params: Promise<{ seasonCompetitionId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "POST");
  if (areaDenied) return areaDenied;

  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return response;
  try {
    const { seasonCompetitionId } = await params;
    const body = (await request.json().catch(() => ({}))) as { published?: unknown; round?: unknown; override?: unknown; overrideReason?: unknown };
    if (typeof body.published !== "boolean") return NextResponse.json({ error: "published must be true or false" }, { status: 400 });
    const round = body.round === undefined || body.round === null ? null : Number(body.round);
    if (round !== null && !Number.isInteger(round)) return NextResponse.json({ error: "round must be a whole number" }, { status: 400 });

    const db = (await clientPromise).db(dbName());
    const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId });
    if (!sc) return NextResponse.json({ error: "Season competition not found" }, { status: 404 });
    const scope = await requireResourceAccess(request, "association", String(sc.owningAssociationId ?? ""));
    if (scope.response) return scope.response;

    // Publishing makes matches public, so the same clash check as the draw screen runs first. Someone who
    // accepts the clashes must say why, and that is audited.
    let overrideReason: string | null = null;
    let overriddenClashes = 0;
    if (body.published) {
      const check = await checkCompetition(db, seasonCompetitionId);
      let inScope: Set<string> | null = null;
      if (round !== null) {
        const rows = await db.collection("league_fixtures").find({ seasonCompetitionId, round }, { projection: { fixtureId: 1 } }).toArray();
        inScope = new Set(rows.map((r) => String(r.fixtureId)));
      }
      const blocks = check ? blockingClashes(check.clashes, inScope) : [];
      if (blocks.length) {
        if (body.override !== true) {
          return NextResponse.json({ error: `${blocks.length} clash${blocks.length === 1 ? "" : "es"} must be fixed or overridden before publishing`, clashes: blocks.slice(0, 50), canOverride: true }, { status: 409 });
        }
        overrideReason = cleanOverrideReason(body.overrideReason);
        if (!overrideReason) return NextResponse.json({ error: "Overriding clashes needs a reason of at least 15 characters", clashes: blocks.slice(0, 50), canOverride: true }, { status: 400 });
        overriddenClashes = blocks.length;
      }
    }

    const count = await setFixturesPublished(db, seasonCompetitionId, body.published, round);
    await logPlatformAudit({
      userId: user.userId, userEmail: user.email, category: "fixture", action: body.published ? "publish" : "unpublish", resourceType: "season_competition", resourceId: seasonCompetitionId,
      summary: `${body.published ? "Published" : "Unpublished"} ${count} matches${round !== null ? ` in round ${round}` : ""}`, after: { count, round, ...(overrideReason ? { clashOverride: { reason: overrideReason, clashes: overriddenClashes } } : {}) },
    });
    return NextResponse.json({ ok: true, count });
  } catch (e) {
    console.error("fixtures publish failed:", e);
    return NextResponse.json({ error: "Failed to update matches" }, { status: 500 });
  }
}
