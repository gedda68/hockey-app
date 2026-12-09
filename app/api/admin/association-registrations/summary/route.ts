// Registration totals for an association: by status and by club, for one season.
// Association users see their own association; a platform administrator picks one with ?associationId=.

import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireResourceAccess } from "@/lib/auth/middleware";

export async function GET(request: NextRequest) {
  const areaDenied = await areaGuard("members", "GET");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const isSuper = session.role === "super-admin";
  const associationId = (sp.get("associationId") || (isSuper ? "" : session.associationId || "")).trim();
  if (!associationId) return NextResponse.json({ error: "No association selected" }, { status: 400 });
  const { response } = await requireResourceAccess(request, "association", associationId);
  if (response) return response;

  try {
    const db = (await clientPromise).db(dbName());
    const col = db.collection("association-registrations");
    const rawSeasons = (await col.distinct("seasonYear", { associationId })) as (number | string)[];
    const seasons = [...new Set(rawSeasons.map(Number).filter(Number.isFinite))].sort((a, b) => b - a);
    const asked = parseInt(sp.get("season") || "", 10);
    const season = Number.isFinite(asked) ? asked : seasons[0];
    if (season === undefined) return NextResponse.json({ associationId, season: null, seasons, total: 0, byStatus: [], byClub: [] });

    const match = { associationId, seasonYear: { $in: [season, String(season)] } };
    const [byStatus, byClubRaw] = await Promise.all([
      col.aggregate([{ $match: match }, { $group: { _id: "$status", n: { $sum: 1 }, fees: { $sum: { $ifNull: ["$totalFee", 0] } } } }]).toArray(),
      col.aggregate([{ $match: match }, { $group: { _id: { club: "$clubId", status: "$status" }, n: { $sum: 1 } } }]).toArray(),
    ]);
    const clubIds = [...new Set(byClubRaw.map((r) => String(r._id.club ?? "")).filter(Boolean))];
    const clubs = clubIds.length ? await db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { id: 1, clubId: 1, name: 1, logo: 1 } }).toArray() : [];
    const nameOf = new Map<string, { name: string; logo?: string }>();
    for (const c of clubs) for (const k of [c.id, c.clubId]) if (k) nameOf.set(String(k), { name: String(c.name ?? k), logo: c.logo ? String(c.logo) : undefined });

    const perClub = new Map<string, { clubId: string; name: string; logo?: string; total: number; byStatus: Record<string, number> }>();
    for (const r of byClubRaw) {
      const id = String(r._id.club ?? "");
      const row = perClub.get(id) ?? { clubId: id, name: nameOf.get(id)?.name ?? (id || "No club"), logo: nameOf.get(id)?.logo, total: 0, byStatus: {} };
      row.total += r.n;
      row.byStatus[String(r._id.status ?? "unknown")] = (row.byStatus[String(r._id.status ?? "unknown")] ?? 0) + r.n;
      perClub.set(id, row);
    }
    return NextResponse.json({
      associationId, season, seasons,
      total: byStatus.reduce((a, r) => a + r.n, 0),
      byStatus: byStatus.map((r) => ({ status: String(r._id ?? "unknown"), count: r.n, fees: r.fees })).sort((a, b) => b.count - a.count),
      byClub: [...perClub.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
