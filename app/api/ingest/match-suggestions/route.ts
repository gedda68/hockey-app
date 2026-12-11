// POST /api/ingest/match-suggestions
// An outside service (video analysis, a live data provider) proposes match events. They are stored as "proposed"
// and only appear to the scorer, who confirms or rejects each one. Nothing here touches the match itself.
// Safe to send twice: a suggestion is identified by (fixture, source, externalId).

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { requireIngestToken } from "@/lib/competitions/ingestAuth";
import { IngestSchema, SUGGESTIONS_COLLECTION, type SuggestionRow } from "@/lib/competitions/matchSuggestions";

export async function POST(request: NextRequest) {
  const denied = requireIngestToken(request);
  if (denied) return denied;
  try {
    const body = IngestSchema.parse(await request.json());
    const db = (await clientPromise).db(dbName());
    const fixture = await db.collection("league_fixtures").findOne({ fixtureId: body.fixtureId }, { projection: { fixtureId: 1, seasonCompetitionId: 1, homeTeamId: 1, awayTeamId: 1, resultStatus: 1 } });
    if (!fixture) return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
    if (fixture.resultStatus === "approved") return NextResponse.json({ error: "This result is approved; suggestions are closed." }, { status: 409 });
    const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId: fixture.seasonCompetitionId }, { projection: { owningAssociationId: 1 } });

    const teams = new Set([String(fixture.homeTeamId ?? ""), String(fixture.awayTeamId ?? "")]);
    const col = db.collection(SUGGESTIONS_COLLECTION);
    let created = 0;
    let duplicates = 0;
    const rejected: { externalId: string; reason: string }[] = [];
    for (const s of body.suggestions) {
      if (!teams.has(s.teamId)) { rejected.push({ externalId: s.externalId, reason: "teamId is not the home or away team" }); continue; }
      const row: SuggestionRow = {
        suggestionId: randomUUID(),
        fixtureId: body.fixtureId,
        seasonCompetitionId: String(fixture.seasonCompetitionId ?? ""),
        owningAssociationId: String(sc?.owningAssociationId ?? ""),
        source: body.source,
        externalId: s.externalId,
        status: "proposed",
        kind: s.kind,
        teamId: s.teamId,
        memberId: s.memberId ?? "",
        assistMemberId: s.assistMemberId ?? null,
        outcome: s.outcome ?? null,
        minute: s.minute ?? null,
        period: s.period ?? null,
        confidence: s.confidence,
        videoTimeSec: s.videoTimeSec ?? null,
        clipUrl: s.clipUrl ?? null,
        createdAt: new Date().toISOString(),
      };
      const r = await col.updateOne({ fixtureId: body.fixtureId, source: body.source, externalId: s.externalId }, { $setOnInsert: row }, { upsert: true });
      if (r.upsertedCount === 1) created++; else duplicates++;
    }
    if (created > 0) {
      await logPlatformAudit({
        userId: `ingest:${body.source}`,
        userEmail: "",
        category: "fixture",
        action: "match_suggestions_received",
        resourceType: "fixture",
        resourceId: body.fixtureId,
        summary: `Received ${created} suggested event${created === 1 ? "" : "s"} from ${body.source}`,
        metadata: { seasonCompetitionId: String(fixture.seasonCompetitionId ?? ""), owningAssociationId: String(sc?.owningAssociationId ?? ""), source: body.source, created, duplicates },
      });
    }
    return NextResponse.json({ ok: true, created, duplicates, rejected });
  } catch (e) {
    if (e instanceof ZodError) return NextResponse.json({ error: "Validation failed", details: e.issues }, { status: 400 });
    console.error("POST /api/ingest/match-suggestions:", e);
    return NextResponse.json({ error: "Failed to store suggestions" }, { status: 500 });
  }
}
