// The shared secret that lets an outside system (a video analysis service, a live data provider) send us data.
// Set MATCH_INGEST_TOKEN in the environment; senders send it as "Authorization: Bearer <token>" or "x-ingest-token".
// Without it set, the ingest endpoints refuse everything.

import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export function requireIngestToken(request: NextRequest): NextResponse | null {
  const expected = process.env.MATCH_INGEST_TOKEN ?? "";
  if (expected.length < 16) return NextResponse.json({ error: "Ingest is not switched on for this site." }, { status: 503 });
  const header = request.headers.get("authorization") ?? "";
  const given = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : (request.headers.get("x-ingest-token") ?? "").trim();
  const ok = given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  return ok ? null : NextResponse.json({ error: "Invalid ingest token." }, { status: 401 });
}
