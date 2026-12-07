// app/api/events/route.ts
// Public API — active, non-expired events with filtering.
// When filtering by clubId, also includes association-level "global" events
// so club & team calendars surface association-wide announcements automatically.

import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { associationChain, associationEventConditions, clubChain, clubEventConditions } from "@/lib/events/visibility";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;

  const category  = sp.get("category");
  const scope     = sp.get("scope");
  const orgType   = sp.get("orgType");
  const orgId     = sp.get("orgId");
  const clubId    = sp.get("clubId");
  const teamId    = sp.get("teamId");
  const assocId   = sp.get("associationId");
  const from      = sp.get("from");
  const to        = sp.get("to");
  const tags      = sp.get("tags")?.split(",");
  const limit     = Math.min(parseInt(sp.get("limit") || "50"), 200);
  const upcoming  = sp.get("upcoming") === "true";

  try {
    const client = await clientPromise;
    const db = client.db(dbName());

    const now = new Date();

    // Base visibility filter (public, non-deleted, active)
    const baseFilter: Record<string, unknown> = {
      deleted:    { $ne: true },
      status:     { $in: ["scheduled", "postponed"] },
      visibility: "public",
    };

    if (upcoming) {
      baseFilter.startDate = { $gte: now };
    } else if (from || to) {
      const range: Record<string, Date> = {};
      if (from) range.$gte = new Date(from);
      if (to)   range.$lte = new Date(to);
      baseFilter.startDate = range;
    }

    if (category && category !== "all") baseFilter.category = category;
    if (scope    && scope    !== "all") baseFilter.scope    = scope;
    if (orgType  && orgType  !== "all") baseFilter["organization.type"] = orgType;
    if (orgId)  baseFilter["organization.id"] = orgId;
    if (tags && tags.length > 0) baseFilter.tags = { $in: tags };

    // ── Scope-aware org filter ──────────────────────────────────────────────
    // For club/team calendars, surface:
    //   1. Events directly owned by the club/team
    //   2. Association-global events (calendarPropagation = "global"|"association")
    //      that belong to the same association as the club

    if (clubId) {
      // The club's own events plus what the associations above share down; never another club's events.
      baseFilter.$or = clubEventConditions([clubId], await clubChain(db, [clubId]));
    } else if (teamId) {
      baseFilter.$or = [
        { "organization.id": teamId },
        { "references.teamIds": teamId },
      ];
    } else if (assocId) {
      // Association calendar: its own events plus what the associations above share down
      baseFilter.$or = associationEventConditions(assocId, (await associationChain(db, assocId)).slice(1));
    }

    const events = await db
      .collection("events")
      .find(baseFilter)
      .sort({ startDate: 1 })
      .limit(limit)
      .toArray();

    const eventsFormatted = events.map((event) => ({
      ...event,
      _id: event._id.toString(),
      startDate: (event.startDate as Date)?.toISOString?.() ?? event.startDate,
      endDate:   (event.endDate  as Date)?.toISOString?.() ?? event.endDate,
      createdAt: (event.createdAt as Date)?.toISOString?.() ?? event.createdAt,
      updatedAt: (event.updatedAt as Date)?.toISOString?.() ?? event.updatedAt,
    }));

    return NextResponse.json({
      events: eventsFormatted,
      count: eventsFormatted.length,
      query: { category, scope, orgType, from, to, upcoming },
    });
  } catch (error) {
    console.error("Error fetching events:", error);
    return NextResponse.json({ error: "Failed to fetch events" }, { status: 500 });
  }
}
