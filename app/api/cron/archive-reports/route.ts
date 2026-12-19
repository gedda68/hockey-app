// GET /api/cron/archive-reports — saves each club's and association's reports once a month so history builds up on its own.
// Runs on days 1 to 5; organisations already saved for the month are skipped, so a long list simply carries over.
// Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { ASSOC_ONLY, buildReport, KIND_LABEL, KINDS, SNAPSHOTS, type Kind, type ReportParams } from "@/lib/insights/server";
import { MIN_SQUAD_DEFAULT } from "@/lib/insights/league";
import { loggedCron } from "@/lib/health/cronLog";

const PER_RUN = 120;

async function GET_handler(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(request.url).searchParams.get("secret");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = (await clientPromise).db(dbName());
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const year = now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  const p: ReportParams = { year, season: String(year), minSquad: MIN_SQUAD_DEFAULT, opening: null, from: `${year - 1}-07-01`, to: `${year}-06-30` };

  const [assocs, clubs, done] = await Promise.all([
    db.collection("associations").find({}, { projection: { associationId: 1, name: 1 } }).toArray(),
    db.collection("clubs").find({}, { projection: { id: 1, clubId: 1, slug: 1, name: 1 } }).toArray(),
    db.collection(SNAPSHOTS).find({ auto: true, month }, { projection: { scopeType: 1, scopeId: 1, kind: 1 } }).toArray(),
  ]);
  const have = new Set(done.map((d) => `${d.scopeType}|${d.scopeId}|${d.kind}`));
  const orgs = [
    ...assocs.map((a) => ({ type: "association" as const, id: String(a.associationId), name: String(a.name ?? a.associationId) })),
    ...clubs.map((c) => ({ type: "club" as const, id: String(c.id ?? c.clubId ?? c.slug), name: String(c.name ?? c.id) })),
  ];

  let saved = 0, orgsDone = 0, failed = 0;
  for (const org of orgs) {
    const kinds: Kind[] = KINDS.filter((k) => !ASSOC_ONLY.includes(k) || org.type === "association");
    const todo = kinds.filter((k) => !have.has(`${org.type}|${org.id}|${k}`));
    if (!todo.length) continue;
    if (orgsDone >= PER_RUN) break;
    orgsDone++;
    for (const kind of todo) {
      try {
        const out = await buildReport(db, { type: org.type, id: org.id }, kind, p);
        await db.collection(SNAPSHOTS).insertOne({ snapshotId: `rpt-${uuidv4()}`, packId: `auto-${month}`, scopeType: org.type, scopeId: org.id, organisation: org.name, kind, title: `${KIND_LABEL[kind]}: ${month}`, label: month, params: p, data: out.data, sheets: out.sheets, auto: true, month, createdAt: now.toISOString(), createdBy: "system" });
        saved++;
      } catch (e) { failed++; console.error(`archive-reports ${org.type} ${org.id} ${kind}:`, e); }
    }
  }
  return NextResponse.json({ month, organisationsProcessed: orgsDone, saved, failed, remaining: Math.max(0, orgs.length - orgsDone) });
}

export const GET = loggedCron("archive-reports", GET_handler);
