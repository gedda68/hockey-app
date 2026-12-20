// app/api/admin/nominations/periods/route.ts
// GET – return nomination periods (optionally filtered by season / ageGroup)
// PUT – upsert (create or update) a nomination period — allows admins to
//       override the start/end dates that were auto-calculated from the tournament

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { userCanAccessAssociationResource, userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { cleanSharing } from "@/lib/sharing/reach";
import { periodOwnerFor, viewerFromSession, visiblePeriodsFilter } from "@/lib/nominations/periodScope";
import { requirePermission } from "@/lib/auth/middleware";
import {
  defaultNominationStart,
  type UpsertNominationPeriodRequest,
} from "@/types/tournaments";

// ─── GET /api/admin/nominations/periods ──────────────────────────────────────
export async function GET(request: NextRequest) {
  try {
    const { response: authRes } = await requirePermission(
      request,
      "selection.view",
    );
    if (authRes) return authRes;

    const { searchParams } = new URL(request.url);
    const season = searchParams.get("season");
    const ageGroup = searchParams.get("ageGroup");

    const client = await clientPromise;
    const db = client.db(dbName());

    const query: Record<string, unknown> = {};
    if (season) query.season = season;
    if (ageGroup) query.ageGroup = ageGroup;
    // Only the periods this login owns or has had shared down to it
    const session = await getSession();
    if (session) Object.assign(query, await visiblePeriodsFilter(db, viewerFromSession(session)));

    const periods = await db
      .collection("rep_nomination_periods")
      .find(query)
      .sort({ season: -1, ageGroup: 1 })
      .limit(10000).toArray();

    return NextResponse.json(
      periods.map((p) => ({ ...p, _id: p._id.toString() })),
    );
  } catch (error: unknown) {
    console.error("GET /api/admin/nominations/periods error:", error);
    return NextResponse.json(
      { error: "Failed to fetch nomination periods" },
      { status: 500 },
    );
  }
}

// ─── PUT /api/admin/nominations/periods ──────────────────────────────────────
async function PUT_handler(request: NextRequest) {
  const areaDenied = await areaGuard("teams", "PUT");
  if (areaDenied) return areaDenied;

  try {
    const { response: authRes } = await requirePermission(
      request,
      "selection.manage",
    );
    if (authRes) return authRes;

    const body: UpsertNominationPeriodRequest = await request.json();
    const {
      season,
      ageGroup,
      startDate,
      endDate,
      isStartCustom = true,
      isEndCustom = true,
      linkedTournamentId,
    } = body;

    if (!season || !ageGroup || !startDate || !endDate) {
      return NextResponse.json(
        { error: "season, ageGroup, startDate and endDate are required" },
        { status: 400 },
      );
    }

    if (endDate < startDate) {
      return NextResponse.json(
        { error: "End date must be on or after start date" },
        { status: 400 },
      );
    }

    const client = await clientPromise;
    const db = client.db(dbName());

    const now = new Date().toISOString();

    // The period belongs to the tournament's host; with no tournament, to the saver's own association or club.
    const session = await getSession();
    const linked = linkedTournamentId ? await db.collection("rep_tournaments").findOne({ tournamentId: linkedTournamentId }, { projection: { hostType: 1, hostId: 1 } }) : null;
    const owned = periodOwnerFor(linked as never)
      ?? (session?.associationId && !session.clubId ? periodOwnerFor({ hostType: "association", hostId: session.associationId }) : session?.clubId ? periodOwnerFor({ hostType: "club", hostId: session.clubId }) : null);
    if (owned && session && session.role !== "super-admin") {
      const covers = owned.owner.type === "association" ? await userCanAccessAssociationResource(session, owned.owner.id) : await userCanAccessClubResource(session, owned.owner.id);
      if (!covers) return NextResponse.json({ error: "Forbidden - this nomination period belongs to another organisation" }, { status: 403 });
    }
    const sharing = owned ? (body.sharing !== undefined ? cleanSharing(owned.owner.type, body.sharing) : undefined) : undefined;

    const result = await db.collection("rep_nomination_periods").findOneAndUpdate(
      { season, ageGroup, ...(owned ? { $or: [{ ownerId: owned.owner.id }, { ownerId: { $exists: false } }] } : {}) },
      {
        $set: {
          ...(owned ? { ownerType: owned.owner.type, ownerId: owned.owner.id } : {}),
          ...(sharing ? { sharing } : {}),
          startDate,
          endDate,
          isStartCustom,
          isEndCustom,
          ...(linkedTournamentId !== undefined && { linkedTournamentId }),
          updatedAt: now,
        },
        $setOnInsert: {
          periodId: `period-${Date.now()}`,
          season,
          ageGroup,
          ...(owned && !sharing ? { sharing: owned.sharing } : {}),
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: "after" },
    );

    return NextResponse.json({ ...result, _id: result!._id.toString() });
  } catch (error: unknown) {
    console.error("PUT /api/admin/nominations/periods error:", error);
    return NextResponse.json(
      { error: "Failed to save nomination period" },
      { status: 500 },
    );
  }
}

export const PUT = auditedRoute(PUT_handler);
