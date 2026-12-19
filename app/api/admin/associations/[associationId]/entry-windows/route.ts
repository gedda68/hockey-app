/**
 * Association side: open or close team entries for a season competition.
 *   GET   → every season competition of this association with its entry window (if any) and how many entries it has
 *   POST  { seasonCompetitionId, opensAt?, closesAt?, entryFeeCents, note?, status: "open" | "closed" }  → set the window
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { ENTRIES, WINDOWS, cleanWindow } from "@/lib/teamEntries";

type Params = { params: Promise<{ associationId: string }> };
const PERMS = ["competitions.manage", "competitions.fixtures"] as const;

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  try {
    const areaDenied = await areaGuard("competitions", "GET");
    if (areaDenied) return areaDenied;
    const { response } = await requireAnyPermission(request, [...PERMS]);
    if (response) return response;
    const { associationId } = await params;
    const scope = await requireResourceAccess(request, "association", associationId);
    if (scope.response) return scope.response;
    const db = await getDatabase();
    const comps = await db.collection("season_competitions").find({ owningAssociationId: associationId }, { projection: { seasonCompetitionId: 1, name: 1, competitionId: 1, season: 1, status: 1 } }).sort({ createdAt: -1 }).limit(100).toArray();
    const ids = comps.map((c) => String(c.seasonCompetitionId));
    const [windows, counts] = await Promise.all([
      db.collection(WINDOWS).find({ seasonCompetitionId: { $in: ids } }, { projection: { _id: 0 } }).toArray(),
      db.collection(ENTRIES).aggregate([{ $match: { seasonCompetitionId: { $in: ids } } }, { $group: { _id: { s: "$seasonCompetitionId", t: "$status" }, n: { $sum: 1 } } }]).toArray(),
    ]);
    const rows = comps.map((c) => {
      const id = String(c.seasonCompetitionId);
      const by: Record<string, number> = {};
      for (const k of counts) if (k._id.s === id) by[String(k._id.t)] = k.n;
      return { seasonCompetitionId: id, name: String(c.name ?? id), window: windows.find((w) => String(w.seasonCompetitionId) === id) ?? null, entries: by };
    });
    return NextResponse.json({ competitions: rows });
  } catch (e) {
    console.error("entry-windows GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const areaDenied = await areaGuard("competitions", "POST");
  if (areaDenied) return areaDenied;
  try {
    const { user, response } = await requireAnyPermission(request, [...PERMS]);
    if (response) return response;
    const { associationId } = await params;
    const scope = await requireResourceAccess(request, "association", associationId);
    if (scope.response) return scope.response;
    const v = cleanWindow(await request.json().catch(() => null));
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const db = await getDatabase();
    const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId: v.value.seasonCompetitionId, owningAssociationId: associationId }, { projection: { _id: 1 } });
    if (!sc) return NextResponse.json({ error: "That competition isn't yours" }, { status: 404 });
    await db.collection(WINDOWS).updateOne({ seasonCompetitionId: v.value.seasonCompetitionId }, { $set: { ...v.value, associationId, updatedAt: new Date().toISOString(), updatedBy: String(user.userId ?? "") } }, { upsert: true });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("entry-windows POST error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
