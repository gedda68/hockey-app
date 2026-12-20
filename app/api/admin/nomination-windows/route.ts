/**
 * GET  /api/admin/nomination-windows  — list windows (filtered by season, category, scopeId, status)
 * POST /api/admin/nomination-windows  — create a new window
 */

import { cleanSharing } from "@/lib/sharing/reach";
import { areaGuard } from "@/lib/access/enforce";
import { classifyPosition } from "@/lib/nominations/clubPositions";
import { resolveWindowScope } from "@/lib/nominations/scopeResolve";
import { cleanFee } from "@/lib/nominations/fee";
import { resolveRequirements } from "@/lib/credentials/windowRequirements";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import type { CreateWindowRequest, NominationWindow } from "@/types/nominations";
import { birthYearRangeForGroup } from "@/types/nominations";

// ── GET ───────────────────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const { user, response } = await requirePermission(req, "selection.manage");
  if (response) return response;

  const { searchParams } = req.nextUrl;
  const seasonYear = searchParams.get("seasonYear") ?? undefined;
  const category   = searchParams.get("category")   ?? undefined;
  const scopeId    = searchParams.get("scopeId")    ?? undefined;
  const status     = searchParams.get("status")     ?? undefined;

  const client = await clientPromise;
  const db = client.db(dbName());

  const query: Record<string, unknown> = {};

  // Scope enforcement
  if (user.role !== "super-admin") {
    const ownScope = user.clubId ?? user.associationId;
    if (ownScope) query.scopeId = ownScope;
  } else if (scopeId) {
    query.scopeId = scopeId;
  }

  if (seasonYear) query.seasonYear = seasonYear;
  if (category)   query.category   = category;
  if (status)     query.status     = status;

  const windows = await db
    .collection("nomination_windows")
    .find(query)
    .sort({ openDate: -1, title: 1 })
    .limit(10000).toArray();

  return NextResponse.json({
    windows: windows.map((w) => ({ ...w, _id: w._id.toString() })),
    total: windows.length,
  });
}

// ── POST ──────────────────────────────────────────────────────────────────────
async function POST_handler(req: NextRequest) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  const { user, response } = await requirePermission(req, "selection.manage");
  if (response) return response;

  const body = await req.json() as CreateWindowRequest;

  const {
    category, workflow, title, description,
    ageGroup, gender, linkedTournamentId,
    positionTitle, positionRole,
    associationLevel,
    seasonYear, openDate, closeDate,
    minBirthYear, maxBirthYear,
    requiresFinancialMembership = true,
    requiresStatement = false,
    electorateType = "committee",
  } = body;
  const { requiredAccreditation, requiredSafety } = body as { requiredAccreditation?: { minLevelKey?: string }; requiredSafety?: string[] };

  const client = await clientPromise;
  const db = client.db(dbName());
  // The club or association comes from the login unless a super admin chooses one
  const sc = await resolveWindowScope(db, user as { clubId?: string; associationId?: string }, body as { scopeType?: string; scopeId?: string; scopeName?: string });
  if (!sc.ok) return NextResponse.json({ error: sc.error }, { status: 400 });
  const { scopeType, scopeId, scopeName } = sc;

  // Validation
  if (category === "club-position" && ["committee", "admin"].includes(classifyPosition({ positionRole, positionTitle, title }))) {
    return NextResponse.json({ error: "Committee and administration positions are nominated and elected at an AGM or special meeting. Use Meetings & Elections." }, { status: 400 });
  }
  if (!category || !workflow || !title || !seasonYear || !openDate || !closeDate) {
    return NextResponse.json(
      { error: "category, workflow, title, seasonYear, openDate, closeDate are required" },
      { status: 400 }
    );
  }

  if (closeDate < openDate) {
    return NextResponse.json({ error: "closeDate must be on or after openDate" }, { status: 400 });
  }

  // Scope check: non-super-admin can only create windows for their own scope
  if (user.role !== "super-admin") {
    const ownScope = user.clubId ?? user.associationId;
    if (ownScope && scopeId !== ownScope) {
      return NextResponse.json(
        { error: "Forbidden — can only create windows for your own scope" },
        { status: 403 }
      );
    }
  }

  const scopeCheck = await requireResourceAccess(req, scopeType, scopeId);
  if (scopeCheck.response) return scopeCheck.response;

  // Auto-derive birth year range for rep-team windows if not provided
  let resolvedMinBirthYear = minBirthYear;
  let resolvedMaxBirthYear = maxBirthYear;
  if (category === "rep-team" && ageGroup && (!minBirthYear || !maxBirthYear)) {
    const range = birthYearRangeForGroup(ageGroup, parseInt(seasonYear, 10));
    if (range) {
      resolvedMinBirthYear = resolvedMinBirthYear ?? range.minBirthYear;
      resolvedMaxBirthYear = resolvedMaxBirthYear ?? range.maxBirthYear;
    }
  }

  const feeIn = cleanFee((body as { fee?: unknown }).fee);
  if (!feeIn.ok) return NextResponse.json({ error: feeIn.error }, { status: 400 });

  const reqs = await resolveRequirements(db, scopeType, scopeId, { requiredAccreditation, requiredSafety });
  if (!reqs.ok) return NextResponse.json({ error: reqs.error }, { status: 422 });

  const now = new Date().toISOString();
  const windowId = `nw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const window: NominationWindow = {
    windowId,
    category,
    workflow,
    title,
    ...(description        ? { description }        : {}),
    ...(ageGroup           ? { ageGroup }            : {}),
    ...(gender             ? { gender }              : {}),
    ...(linkedTournamentId ? { linkedTournamentId }  : {}),
    ...(positionTitle      ? { positionTitle }       : {}),
    ...(positionRole       ? { positionRole }        : {}),
    scopeType,
    scopeId,
    scopeName,
    // An association's window can be shared with associations and/or clubs below it; a club's never.
    sharing: cleanSharing(scopeType, (body as { sharing?: unknown }).sharing),
    ...(associationLevel   ? { associationLevel }    : {}),
    seasonYear,
    openDate,
    closeDate,
    ...(resolvedMinBirthYear !== undefined ? { minBirthYear: resolvedMinBirthYear } : {}),
    ...(resolvedMaxBirthYear !== undefined ? { maxBirthYear: resolvedMaxBirthYear } : {}),
    requiresFinancialMembership,
    requiresStatement,
    ...reqs.set,
    ...(feeIn.fee ? { fee: feeIn.fee } : {}),
    electorateType,
    status: "draft",
    createdBy: user.userId,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection("nomination_windows").insertOne(window);

  return NextResponse.json({ window }, { status: 201 });
}

export const POST = auditedRoute(POST_handler);
