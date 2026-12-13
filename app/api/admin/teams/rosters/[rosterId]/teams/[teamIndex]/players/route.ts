// app/api/admin/teams/rosters/[rosterId]/teams/[teamIndex]/players/route.ts
// Add player to a team roster + record selection history on the member.

import { memberCanPlayForClubFilter } from "@/lib/transfers/secondClub";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { areaGuard, rosterScopeGuard } from "@/lib/access/enforce";
import { grantRelease } from "@/lib/members/sharing";
import { blockIfKeptApart } from "@/lib/protection/server";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import {
  requirePermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import {
  generateTraceId,
  logAdminTelemetry,
  logAdminError,
} from "@/lib/observability/adminTelemetry";
import {
  ACTIVE_MEMBERSHIP_STATUSES,
} from "@/lib/rosters/memberClubQuery";
import { checkTeamEligibility } from "@/lib/rosters/teamEligibility";
import { sendTeamSelectionEmail } from "@/lib/notifications/teamSelectionNotify";

async function POST_handler(
  request: NextRequest,
  context: { params: Promise<{ rosterId: string; teamIndex: string }> },
) {
  const __areaDenied = await areaGuard("teams", "POST", {});
  if (__areaDenied) return __areaDenied;

  {
    const __p = (await context.params) as { rosterId: string; teamIndex?: string };
    const __scopeDenied = await rosterScopeGuard("POST", __p.rosterId, __p.teamIndex !== undefined ? parseInt(String(__p.teamIndex), 10) : undefined, { need: "E" });
    if (__scopeDenied) return __scopeDenied;
  }

  const traceId = generateTraceId();
  try {
    const { rosterId, teamIndex: teamIndexStr } = await context.params;
    const teamIndex = parseInt(teamIndexStr);
    const body = await request.json();
    const { playerId, number, position } = body;

    if (!playerId) {
      return NextResponse.json(
        { error: "Player ID is required" },
        { status: 400 },
      );
    }

    const client = await clientPromise;
    const db = client.db(dbName());

    // Get roster
    const roster = await db.collection("teamRosters").findOne({ id: rosterId });
    if (!roster) {
      return NextResponse.json({ error: "Roster not found" }, { status: 404 });
    }

    const { response: permRes } = await requirePermission(request, "team.edit");
    if (permRes) return permRes;
    if (roster.clubId) {
      const { response: scopeRes } = await requireResourceAccess(
        request,
        "club",
        String(roster.clubId),
      );
      if (scopeRes) return scopeRes;
    }

    if (!roster.teams || !roster.teams[teamIndex]) {
      return NextResponse.json({ error: "Team not found" }, { status: 404 });
    }

    const rosterClubId = roster.clubId != null ? String(roster.clubId) : "";
    if (!rosterClubId) {
      return NextResponse.json(
        { error: "Roster has no club; cannot verify membership" },
        { status: 400 },
      );
    }

    const memberFilter = {
      ...memberCanPlayForClubFilter(rosterClubId),
      "membership.status": { $in: ACTIVE_MEMBERSHIP_STATUSES },
    };
    const pid = String(playerId).trim();
    let member = await db.collection("members").findOne({
      memberId: pid,
      ...memberFilter,
    });
    if (!member && /^[0-9a-f]{24}$/i.test(pid)) {
      try {
        member = await db.collection("members").findOne({
          _id: new ObjectId(pid),
          ...memberFilter,
        });
      } catch {
        /* invalid ObjectId */
      }
    }
    if (!member) {
      return NextResponse.json(
        {
          error:
            "Player not found or not an active member of this club",
          code: "NOT_CLUB_MEMBER",
        },
        { status: 403 },
      );
    }

    {
      const mates = ((roster.teams[teamIndex].players ?? []) as { memberId?: string; playerId?: string; id?: string }[]).map((x) => String(x.memberId ?? x.playerId ?? x.id ?? ""));
      const kept = await blockIfKeptApart(db, [String(member.memberId), ...mates], { place: "team_roster", resourceId: `${rosterId}:${teamIndex}` });
      if (kept) return kept;
    }

    const pi  = member.personalInfo ?? {};
    const mem = member.membership   ?? {};

    // Eligibility: age for seniors, and teams may be at most one grade apart.
    const sameSeason = await db
      .collection("teamRosters")
      .find({
        clubId: roster.clubId,
        season: roster.season,
        ...(roster.category ? { category: roster.category } : {}),
      })
      .project({ id: 1, teams: 1 })
      .toArray();
    const existing: { teamName: string; rosterId: string }[] = [];
    for (const r of sameSeason) {
      for (const t of (r.teams ?? []) as { name?: string; players?: { id?: string; playerId?: string; memberId?: string }[] }[]) {
        if (
          (t.players ?? []).some(
            (p) => (p.memberId ?? p.playerId ?? p.id) === member.memberId,
          )
        ) {
          existing.push({ teamName: String(t.name ?? ""), rosterId: String(r.id ?? "") });
        }
      }
    }
    const verdict = checkTeamEligibility({
      category: roster.category,
      season: roster.season,
      dateOfBirth: pi.dateOfBirth,
      newTeamName: String(roster.teams[teamIndex].name ?? ""),
      existing,
    });
    if (!verdict.ok) {
      return NextResponse.json(
        { error: verdict.reason, code: verdict.code },
        { status: 409 },
      );
    }

    // Create player object for roster
    const rosterPlayer = {
      id:               member.memberId,
      playerId:         member.memberId,
      memberId:         member.memberId,
      firstName:        pi.firstName   ?? "",
      lastName:         pi.lastName    ?? "",
      preferredName:    pi.preferredName ?? "",
      membershipNumber: mem.memberNumber ?? member.memberId,
      dateOfBirth:      pi.dateOfBirth ?? "",
      number:           number   ?? "",
      position:         position ?? "",
      captain:          false,
      viceCaptain:      false,
    };

    const userId   = "admin-temp";
    const userName = "Admin User";

    // Selection history entry for the roster change log
    const rosterHistoryEntry = {
      id:        `change-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: new Date().toISOString(),
      userId,
      userName,
      action:    "player_added",
      details: {
        playerId:  member.memberId,
        playerName:`${pi.firstName ?? ""} ${pi.lastName ?? ""}`.trim(),
        teamIndex,
        teamName:  roster.teams[teamIndex].name,
        location:  "team",
        number:    number   ?? "",
        position:  position ?? "",
      },
    };

    // Selection history entry stored on the member
    const memberSelectionEntry = {
      id:            `sel-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      season:        roster.season   ?? new Date().getFullYear().toString(),
      division:      roster.division ?? "",
      category:      roster.category ?? "",
      gender:        roster.gender   ?? "",
      teamName:      roster.teams[teamIndex].name,
      rosterId,
      number:        number   ?? "",
      position:      position ?? "",
      selectedBy:    userId,
      selectedByName:userName,
      selectedDate:  new Date().toISOString(),
      deselectedDate:   null,
      deselectedReason: null,
      weekNumber:    null,
      gameDate:      null,
    };

    // Add player to team roster
    const updateField = `teams.${teamIndex}.players`;
    await db.collection("teamRosters").updateOne(
      { id: rosterId },
      {
        $push: {
          [updateField]:  rosterPlayer,
          changeHistory:  rosterHistoryEntry,
        } as any,
        $set: { lastUpdated: new Date().toISOString() },
      },
    );

    // Record selection history on the member
    await db.collection("members").updateOne(
      { memberId: member.memberId },
      {
        $push: { teamSelectionHistory: memberSelectionEntry } as any,
        $set:  { updatedAt: new Date().toISOString() },
      },
    );

    // Being placed in a team releases medical / emergency / blue card details to that club's team staff
    // for the season (and is shown to the member on My Details).
    if (roster.clubId != null) {
      await grantRelease(db, String(member.memberId), {
        purpose: "team-acceptance",
        audience: "club",
        scopeId: String(roster.clubId),
        label: `${(roster as { clubName?: string }).clubName ?? "Club"} — ${roster.teams[teamIndex].name}`,
        seasonYear: parseInt(String(roster.season ?? new Date().getFullYear()), 10) || new Date().getFullYear(),
        source: rosterId,
      }).catch((e) => console.error("grantRelease failed", e));
    }

    const contact = (member as { contact?: { email?: string } }).contact;
    const to = contact?.email?.trim();
    const displayName =
      `${pi.firstName ?? ""} ${pi.lastName ?? ""}`.trim() ||
      (member as { personalInfo?: { displayName?: string } }).personalInfo
        ?.displayName ||
      member.memberId;
    const clubName =
      (roster as { clubName?: string }).clubName?.trim() || "your club";
    if (to) {
      void sendTeamSelectionEmail({
        to,
        memberDisplayName: displayName,
        clubName,
        teamName: roster.teams[teamIndex].name,
        division: String(roster.division ?? ""),
        season: String(roster.season ?? new Date().getFullYear()),
      }).catch(() => {});
    }

    logAdminTelemetry("admin.roster.add_player", {
      traceId,
      rosterId,
      teamIndex,
      playerId:  String(member.memberId ?? playerId),
      clubId:    roster.clubId != null ? String(roster.clubId) : null,
      season:    String(roster.season ?? ""),
    });

    return NextResponse.json({
      success: true,
      player: rosterPlayer,
      history: {
        roster:          rosterHistoryEntry,
        playerSelection: memberSelectionEntry,
      },
    });
  } catch (error: unknown) {
    logAdminError("admin.roster.add_player.error", traceId, error);
    return NextResponse.json(
      {
        error:   "Failed to add player",
        details: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}

export const POST = auditedRoute(POST_handler);
