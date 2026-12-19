/**
 * Association side: the fantasy league.
 *   GET   → every season competition of this association with its league settings (if any) and how many fans have joined
 *   POST  { seasonCompetitionId, enabled, name?, rules?, squad?: { enabled, cap }, sponsors?: [{ name, logoUrl?, url? }] (up to 3, https only) }  → switch the league on or off, set its rules and sponsors
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { JOINS, LEAGUES, leagueIdFor, setLeague } from "@/lib/fantasy/service";
import { cleanRules, cleanSponsors } from "@/lib/fantasy/rules";
import { squadSettings } from "@/lib/fantasy/squadRules";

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
    const comps = await db.collection("season_competitions").find({ owningAssociationId: associationId }, { projection: { seasonCompetitionId: 1, name: 1 } }).limit(200).toArray();
    const ids = comps.map((c) => leagueIdFor(String(c.seasonCompetitionId)));
    const [leagues, counts] = await Promise.all([
      db.collection(LEAGUES).find({ leagueId: { $in: ids } }, { projection: { _id: 0 } }).toArray(),
      db.collection(JOINS).aggregate([{ $match: { leagueId: { $in: ids } } }, { $group: { _id: "$leagueId", n: { $sum: 1 } } }]).toArray(),
    ]);
    return NextResponse.json({
      competitions: comps.map((c) => {
        const id = String(c.seasonCompetitionId), lid = leagueIdFor(id);
        const l = leagues.find((x) => x.leagueId === lid);
        return { seasonCompetitionId: id, name: String(c.name ?? id), league: l ? { enabled: l.enabled === true, name: String(l.name ?? ""), rules: cleanRules(l.rules), sponsors: cleanSponsors(l.sponsors), squad: squadSettings(l as { squad?: unknown }) } : null, players: Number(counts.find((k) => k._id === lid)?.n ?? 0) };
      }),
    });
  } catch (e) {
    console.error("fantasy GET error:", e);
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
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const seasonCompetitionId = String(b?.seasonCompetitionId ?? "");
    if (!seasonCompetitionId) return NextResponse.json({ error: "Choose a competition" }, { status: 400 });
    const r = await setLeague(await getDatabase(), { associationId, seasonCompetitionId, settings: { enabled: b?.enabled === true, name: String(b?.name ?? ""), rules: b?.rules, sponsors: b?.sponsors, squad: b?.squad }, by: String(user.userId ?? "") });
    return r.ok ? NextResponse.json({ ok: true, leagueId: r.leagueId }) : NextResponse.json({ error: r.error }, { status: r.status });
  } catch (e) {
    console.error("fantasy POST error:", e);
    return NextResponse.json({ error: "Failed to save" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
