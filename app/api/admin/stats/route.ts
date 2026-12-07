import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "../../../../lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("reports", "POST");
  if (areaDenied) return areaDenied;

  const { response } = await requirePermission(request, "team.edit");
  if (response) return response;

  try {
    const client = await clientPromise;
    const db = client.db(dbName());
    const body = await request.json();

    const {
      playerId,
      season,
      numberOfGames,
      goals,
      greenCards,
      yellowCards,
      redCards,
      assists,
      cleanSheets, // Relevant for Goalkeepers
    } = body;

    if (!playerId || !season) {
      return NextResponse.json(
        { error: "PlayerID and Season required" },
        { status: 400 }
      );
    }

    // Upsert statistics for that player in that specific season
    const result = await db.collection("statistics").updateOne(
      { playerId, season: season.toString() },
      {
        $set: {
          numberOfGames: Number(numberOfGames) || 0,
          goals: Number(goals) || 0,
          assists: Number(assists) || 0,
          cards: {
            green: Number(greenCards) || 0,
            yellow: Number(yellowCards) || 0,
            red: Number(redCards) || 0,
          },
          cleanSheets: Number(cleanSheets) || 0,
          updatedAt: new Date(),
        },
      },
      { upsert: true }
    );

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
