// app/api/admin/tournaments/route.ts
// GET  – list tournaments (filter by season, ageGroup); D1 host scope filter
// POST – create a new tournament (auto-creates a nomination period when saved)

import { validKnockoutTieBreak, validLadderOrder } from "@/lib/competitions/tieBreaks";
import { periodOwnerFor } from "@/lib/nominations/periodScope";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { ZodError } from "zod";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { userCanAccessRepTournament } from "@/lib/auth/repTournamentScope";
import { CreateRepTournamentBodySchema } from "@/lib/db/schemas/repTournament.schema";
import {
  normalizeRepTournamentHost,
  RepTournamentHostError,
} from "@/lib/tournaments/resolveRepTournamentHost";
import {
  requireRepTournamentResourceAccess,
  type RepTournamentHostDoc,
} from "@/lib/auth/repTournamentScope";
import {
  friday8WeeksBefore,
  defaultNominationStart,
} from "@/types/tournaments";
import type { TournamentEntryRules } from "@/types/tournaments";
import { mergeEntryRules } from "@/lib/tournaments/tournamentEntryRules";

// ─── GET /api/admin/tournaments ───────────────────────────────────────────────
export async function GET(request: NextRequest) {
  const { response } = await requirePermission(request, "selection.manage");
  if (response) return response;
  try {
    const { searchParams } = new URL(request.url);
    const season = searchParams.get("season");
    const ageGroup = searchParams.get("ageGroup");

    const client = await clientPromise;
    const db = client.db(dbName());

    const query: Record<string, string> = {};
    if (season) query.season = season;
    if (ageGroup) query.ageGroup = ageGroup;

    const tournaments = await db
      .collection("rep_tournaments")
      .find(query)
      .sort({ season: -1, ageGroup: 1 })
      .limit(10000).toArray();

    const session = await getSession();
    const visible: typeof tournaments = [];
    for (const t of tournaments) {
      if (await userCanAccessRepTournament(session, t as RepTournamentHostDoc)) {
        visible.push(t);
      }
    }

    return NextResponse.json(
      visible.map((t) => ({ ...t, _id: t._id.toString() })),
    );
  } catch (error: unknown) {
    console.error("GET /api/admin/tournaments error:", error);
    return NextResponse.json(
      { error: "Failed to fetch tournaments" },
      { status: 500 },
    );
  }
}

// ─── POST /api/admin/tournaments ──────────────────────────────────────────────
async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("competitions", "POST");
  if (areaDenied) return areaDenied;

  const { user, response } = await requirePermission(request, "selection.manage");
  if (response) return response;
  try {
    const raw = await request.json();
    const body = CreateRepTournamentBodySchema.parse(raw);

    let hostType = body.hostType;
    let hostId = body.hostId?.trim();
    if (!hostType || !hostId) {
      if (user.associationId) {
        hostType = hostType ?? "association";
        hostId = hostId ?? user.associationId;
      } else if (user.clubId) {
        hostType = hostType ?? "club";
        hostId = hostId ?? user.clubId;
      }
    }
    if (!hostType || !hostId) {
      return NextResponse.json(
        {
          error:
            "hostType and hostId are required (association or club). Sign in with an association or club scope, or send both explicitly.",
        },
        { status: 400 },
      );
    }

    const { season, ageGroup, title, startDate, endDate, location, additionalInfo } =
      body;

    if (!season || !ageGroup || !title || !startDate || !endDate || !location) {
      return NextResponse.json(
        { error: "season, ageGroup, title, startDate, endDate and location are required" },
        { status: 400 },
      );
    }

    if (endDate < startDate) {
      return NextResponse.json(
        { error: "Tournament end date must be on or after start date" },
        { status: 400 },
      );
    }

    const client = await clientPromise;
    const db = client.db(dbName());

    let hostNorm;
    try {
      hostNorm = await normalizeRepTournamentHost(db, {
        hostType,
        hostId,
        brandingAssociationId: body.brandingAssociationId,
      });
    } catch (e: unknown) {
      if (e instanceof RepTournamentHostError) {
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      throw e;
    }

    const scope = await requireRepTournamentResourceAccess(request, hostNorm);
    if (scope.response) return scope.response;

    const now = new Date().toISOString();
    const tournamentId = `tourn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (body.ladderOrder) { const o = validLadderOrder(body.ladderOrder); if (!o.ok) return NextResponse.json({ error: o.error }, { status: 400 }); }
    if (body.knockoutTieBreak) { const k = validKnockoutTieBreak(body.knockoutTieBreak); if (!k.ok) return NextResponse.json({ error: k.error }, { status: 400 }); }
    let entryRules: TournamentEntryRules | undefined;
    if (body.entryRules !== undefined) {
      entryRules = mergeEntryRules(undefined, body.entryRules as Partial<TournamentEntryRules>);
    }

    const tournament = {
      tournamentId,
      season,
      ageGroup,
      gender: body.gender ?? "mixed",
      title,
      startDate,
      endDate,
      location,
      additionalInfo: additionalInfo ?? "",
      // Representative fees are set by the association; a club-hosted tournament carries none and inherits.
      nominationFee: hostNorm.hostType === "club" ? 0 : body.nominationFee ?? 0,
      ...(typeof body.minAge === "number" ? { minAge: body.minAge, maxAge: typeof body.maxAge === "number" ? body.maxAge : null } : {}),
      hostType: hostNorm.hostType,
      hostId: hostNorm.hostId,
      brandingAssociationId: hostNorm.brandingAssociationId,
      ...(entryRules ? { entryRules } : {}),
      ...(body.pointsSystem ? { pointsSystem: body.pointsSystem } : {}),
      ...(body.ladderOrder ? { ladderOrder: body.ladderOrder } : {}),
      ...(body.knockoutTieBreak ? { knockoutTieBreak: body.knockoutTieBreak } : {}),
      resultApprovalRequired: Boolean(body.resultApprovalRequired),
      bonusGoal: Boolean(body.bonusGoal),
      createdAt: now,
      updatedAt: now,
    };

    const result = await db.collection("rep_tournaments").insertOne(tournament);

    await upsertNominationPeriod(db, {
      season,
      ageGroup,
      tournamentStartDate: startDate,
      tournamentId,
      hostType: hostNorm.hostType,
      hostId: hostNorm.hostId,
    });

    return NextResponse.json(
      { ...tournament, _id: result.insertedId.toString() },
      { status: 201 },
    );
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Validation error", details: error.flatten() },
        { status: 400 },
      );
    }
    console.error("POST /api/admin/tournaments error:", error);
    return NextResponse.json(
      { error: "Failed to create tournament" },
      { status: 500 },
    );
  }
}

// ─── Helper: upsert nomination period ────────────────────────────────────────
export async function upsertNominationPeriod(
  db: Db,
  opts: { season: string; ageGroup: string; tournamentStartDate: string; tournamentId: string; hostType?: string; hostId?: string | null },
) {
  const { season, ageGroup, tournamentStartDate, tournamentId } = opts;
  const owned = periodOwnerFor({ hostType: opts.hostType, hostId: opts.hostId });
  const ownerKey = owned ? { ownerId: owned.owner.id } : {};

  // The owner's own period, or one saved before owners existed (it is adopted by the tournament's host).
  const existing = await db
    .collection("rep_nomination_periods")
    .findOne({ season, ageGroup, ...(owned ? { $or: [{ ownerId: owned.owner.id }, { ownerId: { $exists: false } }] } : {}) });

  const now = new Date().toISOString();
  const calculatedEndDate = friday8WeeksBefore(tournamentStartDate);
  const defaultStartDate = defaultNominationStart(season);

  if (!existing) {
    await db.collection("rep_nomination_periods").insertOne({
      periodId: `period-${Date.now()}`,
      season,
      ageGroup,
      startDate: defaultStartDate,
      endDate: calculatedEndDate,
      isStartCustom: false,
      isEndCustom: false,
      linkedTournamentId: tournamentId,
      ...(owned ? { ownerType: owned.owner.type, ownerId: owned.owner.id, sharing: owned.sharing } : {}),
      createdAt: now,
      updatedAt: now,
    });
  } else {
    const updateFields: Record<string, unknown> = {
      linkedTournamentId: tournamentId,
      updatedAt: now,
      ...(owned && !existing.ownerId ? { ownerType: owned.owner.type, ownerId: owned.owner.id, sharing: owned.sharing } : {}),
    };
    if (!existing.isEndCustom) {
      updateFields.endDate = calculatedEndDate;
    }
    await db
      .collection("rep_nomination_periods")
      .updateOne({ _id: existing._id }, { $set: updateFields });
  }
}

export const POST = auditedRoute(POST_handler);
