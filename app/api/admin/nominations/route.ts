// app/api/admin/nominations/route.ts
// GET  - list nominations (filter by season, ageGroup, clubId, status)
// POST - create a new nomination

import { areaGuard } from "@/lib/access/enforce";
import { createNominationFee, notifyFeeDue } from "@/lib/nominations/feeStore";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { upcomingUnavailability } from "@/lib/member/availabilityLookup";
import { todayInZone } from "@/lib/member/availability";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import {
  requirePermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import { getSession } from "@/lib/auth/session";
import { userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { onlyAccessibleClubs } from "@/lib/nominations/listScope";
import { evaluateEligibility } from "@/lib/nominations/evaluateEligibility";
import { pickNominationWindow, type ClubLike } from "@/lib/nominations/windowLookup";
import type { NominationWindow } from "@/types/nominations";
import {
  calcAgeForSeason,
  isEligibleForAgeGroup,
  rangeWithBand,
  type CreateNominationRequest,
} from "@/types/nominations";

// ─── GET /api/admin/nominations ──────────────────────────────────────────────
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
    const clubId = searchParams.get("clubId");

    if (clubId) {
      const { response: scopeRes } = await requireResourceAccess(
        request,
        "club",
        clubId,
      );
      if (scopeRes) return scopeRes;
    }
    const status = searchParams.get("status");
    const playerId = searchParams.get("playerId");
    const memberId = searchParams.get("memberId");

    const client = await clientPromise;
    const db = client.db(dbName());

    const query: Record<string, string> = {};
    if (season) query.season = season;
    if (ageGroup) query.ageGroup = ageGroup;
    if (clubId) query.clubId = clubId;
    if (status) query.status = status;
    if (playerId) query.playerId = playerId;
    if (memberId) query.memberId = memberId;

    let nominations = await db
      .collection("rep_nominations")
      .find(query)
      .sort({ ageGroup: 1, clubName: 1, memberName: 1 })
      .limit(10000).toArray();

    // No club named: only return the clubs this person may see (platform admins see all).
    if (!clubId) {
      const session = await getSession();
      if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
      if (session.role !== "super-admin") {
        nominations = await onlyAccessibleClubs(nominations, (id) => userCanAccessClubResource(session, id));
      }
    }

    // Dates the nominees have marked themselves unavailable (next ~4 months), so selectors see it up front.
    const away = await upcomingUnavailability(
      db,
      nominations.map((n: any) => String(n.memberId ?? n.nomineeId ?? "")),
      todayInZone(),
    );

    return NextResponse.json(
      nominations.map((n: any) => {
        const dates = away.get(String(n.memberId ?? n.nomineeId ?? ""));
        return { ...n, _id: n._id.toString(), ...(dates ? { unavailability: dates } : {}) };
      }),
    );
  } catch (error: unknown) {
    console.error("GET /api/admin/nominations error:", error);
    return NextResponse.json(
      { error: "Failed to fetch nominations" },
      { status: 500 },
    );
  }
}

// ─── POST /api/admin/nominations ─────────────────────────────────────────────
async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  try {
    const { response: authRes } = await requirePermission(
      request,
      "selection.manage",
    );
    if (authRes) return authRes;

    const body: CreateNominationRequest = await request.json();
    const { season, ageGroup, clubId, memberId, playerId, nominatedBy, notes, playerSnapshot, nominationType, role } = body as any;

    if (clubId) {
      const { response: scopeRes } = await requireResourceAccess(
        request,
        "club",
        clubId,
      );
      if (scopeRes) return scopeRes;
    }

    if (!season || !ageGroup || !clubId) {
      return NextResponse.json(
        { error: "season, ageGroup and clubId are required" },
        { status: 400 },
      );
    }

    if (!memberId && !playerId) {
      return NextResponse.json(
        { error: "Either memberId or playerId is required" },
        { status: 400 },
      );
    }

    const client = await clientPromise;
    const db = client.db(dbName());

    // Prevent duplicate nomination — check both memberId and playerId
    const duplicateQuery: Record<string, any>[] = [{ season, ageGroup }];
    if (memberId) duplicateQuery[0].memberId = memberId;
    if (playerId) {
      // Check either memberId OR playerId match to avoid double-nominating the same physical player
      const orClauses: Record<string, any>[] = [];
      if (memberId) orClauses.push({ memberId, season, ageGroup });
      if (playerId) orClauses.push({ playerId, season, ageGroup });
      const existing = await db
        .collection("rep_nominations")
        .findOne({ $or: orClauses });
      if (existing) {
        return NextResponse.json(
          {
            error:
              "This player is already nominated for this age group and season",
          },
          { status: 409 },
        );
      }
    } else {
      // memberId only path
      const existing = await db
        .collection("rep_nominations")
        .findOne({ season, ageGroup, memberId });
      if (existing) {
        return NextResponse.json(
          {
            error:
              "This player is already nominated for this age group and season",
          },
          { status: 409 },
        );
      }
    }

    // Look up the club
    const club = await db
      .collection("clubs")
      .findOne({ $or: [{ id: clubId }, { slug: clubId }, { clubId }] });
    if (!club) {
      return NextResponse.json({ error: "Club not found" }, { status: 404 });
    }

    let firstName = "";
    let lastName = "";
    let dob = "";
    let resolvedMemberId = memberId;

    if (memberId) {
      // --- Lookup via members collection (existing logic) ---
      const member = await db.collection("members").findOne({ memberId });
      if (!member) {
        return NextResponse.json(
          { error: "Member not found" },
          { status: 404 },
        );
      }
      dob = member.personalInfo?.dateOfBirth ?? "";
      firstName = member.personalInfo?.firstName ?? "";
      lastName = member.personalInfo?.lastName ?? "";
    } else if (playerId) {
      // playerId is treated as memberId (members collection is the source of truth)
      const member = await db.collection("members").findOne({ memberId: playerId });
      if (!member) {
        return NextResponse.json(
          { error: "Player not found" },
          { status: 404 },
        );
      }
      dob = member.personalInfo?.dateOfBirth ?? "";
      firstName = member.personalInfo?.firstName ?? "";
      lastName = member.personalInfo?.lastName ?? "";
      resolvedMemberId = playerId;
    }

    if (!dob) {
      return NextResponse.json(
        { error: "Player has no date of birth recorded" },
        { status: 422 },
      );
    }

    const seasonYear = parseInt(season, 10);
    // Skip age eligibility check for official role nominations (coach, manager, umpire etc.)
    if (nominationType !== "official") {
      const tBand = await db.collection("rep_tournaments").findOne({ season, ageGroup }, { projection: { minAge: 1, maxAge: 1 } });
      if (!isEligibleForAgeGroup(dob, ageGroup, seasonYear, rangeWithBand(ageGroup, tBand as { minAge?: number | null; maxAge?: number | null } | null))) {
        const age = calcAgeForSeason(dob, seasonYear);
        return NextResponse.json(
          {
            error: `Player is not age-eligible for ${ageGroup} in ${season}. Their age for ${season} is ${age}.`,
          },
          { status: 422 },
        );
      }
    }

    // Player nominations must go through an open nomination window for this club's association or club.
    // (Official / staff nominations are formalised separately.)
    let window: NominationWindow | null = null;
    if (nominationType !== "official") {
      const candidates = await db
        .collection("nomination_windows")
        .find({ seasonYear: String(season), ageGroup })
        .toArray() as unknown as NominationWindow[];
      const choice = pickNominationWindow(candidates, club as unknown as ClubLike, ageGroup, String(season));
      if (!choice.ok) {
        return NextResponse.json({ error: choice.message }, { status: choice.reason === "none" ? 422 : 409 });
      }
      window = choice.window;
      const check = evaluateEligibility(window, {
        dateOfBirth: dob,
        gender: resolvedMemberId ? (await db.collection("members").findOne({ memberId: resolvedMemberId }))?.personalInfo?.gender : undefined,
      }, "nominate");
      if (!check.eligible) {
        return NextResponse.json(
          { error: check.blocks.map((b) => b.message).join("; "), blocks: check.blocks, warnings: check.warnings },
          { status: 422 },
        );
      }
      const already = await db.collection("rep_nominations").findOne({
        windowId: window.windowId,
        $or: [{ nomineeId: resolvedMemberId }, { memberId: resolvedMemberId }],
        status: { $ne: "withdrawn" },
      });
      if (already) {
        return NextResponse.json({ error: "This player is already nominated in this window" }, { status: 409 });
      }
    }

    const memberName = `${firstName} ${lastName}`.trim();
    const ageAtSeason = calcAgeForSeason(dob, seasonYear);
    const now = new Date().toISOString();

    const nomination: Record<string, any> = {
      nominationId: `nom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      season,
      ageGroup,
      clubId: club.id ?? club.clubId ?? clubId,
      clubName: club.name,
      memberName,
      dateOfBirth: dob,
      ageAtSeason,
      nominatedBy: nominatedBy ?? "",
      nominatedAt: now,
      status: "pending",
      notes: notes ?? "",
      updatedAt: now,
      nominationType: nominationType ?? "player",
      nomineeId: resolvedMemberId,
      nomineeName: memberName,
      nomineeType: "member",
      ...(window ? { windowId: window.windowId } : {}),
      ...(role ? { role } : {}),
      ...(playerSnapshot ? { playerSnapshot } : {}),
    };

    // Store whichever IDs are available
    if (resolvedMemberId) nomination.memberId = resolvedMemberId;
    if (playerId) nomination.playerId = playerId;

    if (window?.fee && resolvedMemberId) {
      const session = await getSession();
      nomination.fee = await createNominationFee(db, { fee: window.fee, memberId: resolvedMemberId, nominationId: nomination.nominationId, windowId: window.windowId, windowTitle: window.title, seasonYear: window.seasonYear, scopeType: window.scopeType, scopeId: window.scopeId, by: session?.userId ?? "system" });
    }
    const result = await db.collection("rep_nominations").insertOne(nomination);
    if (window?.fee && nomination.fee && resolvedMemberId) await notifyFeeDue(db, resolvedMemberId, nomination.fee, window.title, window.scopeName, window.scopeType === "club" ? window.scopeId : undefined);

    return NextResponse.json(
      { ...nomination, _id: result.insertedId.toString() },
      { status: 201 },
    );
  } catch (error: unknown) {
    console.error("POST /api/admin/nominations error:", error);
    return NextResponse.json(
      { error: "Failed to create nomination" },
      { status: 500 },
    );
  }
}

export const POST = auditedRoute(POST_handler);
