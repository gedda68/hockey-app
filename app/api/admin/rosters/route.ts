import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";
import { rosterOwner, rosterScope } from "@/lib/rep/rosterScope";
import { resolveOrigins, originKey, stripRosterOrigins, type RosterPerson } from "@/lib/rep/origins";

// GET - Fetch rosters filtered by season
export async function GET(request: NextRequest) {
  try {
    const { user, response: authRes } = await requirePermission(request, "team.roster");
    if (authRes) return authRes;

    const { searchParams } = new URL(request.url);
    const year = searchParams.get("year"); // Extract year from hook's fetch call

    console.log(`=== GET ROSTERS FOR SEASON: ${year || "ALL"} ===`);

    const db = await getDatabase();
    const rostersCollection = db.collection("rosters");

    // CRITICAL: Construct the query based on the 'year' parameter
    // If no year is passed, it defaults to returning nothing or you can handle as needed
    const query = { ...(year ? { season: year } : {}), ...rosterScope(user) };

    const rosters = await rostersCollection
      .find(query)
      .sort({ ageGroup: 1 })
      .limit(10000).toArray();

    console.log(`✅ Fetched ${rosters.length} rosters for season ${year}`);

    // Where each player came from (club for city/regional teams, association for state teams): looked up now, never saved.
    const withOrigins = await Promise.all(rosters.map(async (r) => {
      const people: RosterPerson[] = [
        ...((r.teams as { players?: RosterPerson[] }[] | undefined) ?? []).flatMap((t) => t.players ?? []),
        ...((r.shadowPlayers as RosterPerson[] | undefined) ?? []),
        ...((r.withdrawn as RosterPerson[] | undefined) ?? []),
      ];
      const origins = await resolveOrigins(db, typeof r.associationId === "string" ? r.associationId : null, people).catch(() => ({}));
      const tag = <T extends RosterPerson>(p: T) => ({ ...p, origin: (origins as Record<string, unknown>)[originKey(p)] });
      return {
        ...r,
        teams: ((r.teams as { players?: RosterPerson[] }[] | undefined) ?? []).map((t) => ({ ...t, players: (t.players ?? []).map(tag) })),
        shadowPlayers: ((r.shadowPlayers as RosterPerson[] | undefined) ?? []).map(tag),
        withdrawn: ((r.withdrawn as RosterPerson[] | undefined) ?? []).map(tag),
      };
    }));

    return NextResponse.json(withOrigins, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch (error) {
    console.error("❌ Error fetching rosters:", error);
    return NextResponse.json(
      { error: "Failed to fetch rosters" },
      { status: 500 },
    );
  }
}

// POST - Create new roster with season validation
async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  try {
    const { user, response: authRes } = await requirePermission(request, "team.edit");
    if (authRes) return authRes;

    const body = await request.json();
    const { ageGroup, season } = body;

    console.log(`=== CREATE ROSTER: ${ageGroup} (${season}) ===`);

    const db = await getDatabase();
    const rostersCollection = db.collection("rosters");

    // 1. Validation: Ensure both required fields exist
    if (!ageGroup || !season) {
      return NextResponse.json(
        { error: "Age Group and Season are required" },
        { status: 400 },
      );
    }

    // 2. Duplicate Check: Search for the pair (AgeGroup + Season)
    const owner = rosterOwner(user, body.associationId);
    const existing = await rostersCollection.findOne({
      ageGroup: ageGroup.trim(),
      season: season.toString(),
      associationId: owner,
    });

    if (existing) {
      console.log(`❌ Conflict: ${ageGroup} already exists for ${season}`);
      return NextResponse.json(
        {
          error: `A roster for ${ageGroup} in the ${season} season already exists.`,
        },
        { status: 400 },
      );
    }

    // 3. Document Construction
    const newRoster = {
      associationId: owner,
      ageGroup: ageGroup.trim(),
      season: season.toString(),
      lastUpdated: body.lastUpdated || new Date().toLocaleDateString("en-AU"),
      teams: stripRosterOrigins({ teams: body.teams || [] }).teams,
      shadowPlayers: body.shadowPlayers || [],
      withdrawn: body.withdrawn || [],
      selectors: body.selectors || [],
      trialInfo: body.trialInfo || null,
      trainingInfo: body.trainingInfo || null,
      tournamentInfo: body.tournamentInfo || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await rostersCollection.insertOne(newRoster);
    console.log("✅ Roster created with ID:", result.insertedId);

    return NextResponse.json(
      {
        message: "Roster created successfully",
        _id: result.insertedId,
        ageGroup: ageGroup,
        season: season,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("❌ Error creating roster:", error);
    return NextResponse.json(
      { error: "Failed to create roster" },
      { status: 500 },
    );
  }
}

export const POST = auditedRoute(POST_handler);
