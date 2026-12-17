/**
 * GET /api/admin/team-tournaments/[entryId]/final-squad
 * The final squads chosen by selection panels for this entry's tournament (selection windows linked to the tournament
 * that have been finalised, ratified or published): who is in each, and who is a reserve. Shadow (train-on) players are left out.
 * The entry page uses this to fill the tournament squad; saving still goes through the entry's own checks
 * (at most 18 players and 2 goalkeepers, and the player-change deadline).
 */
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { pickPlayers } from "@/lib/tournaments/finalSquad";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function GET(req: NextRequest, { params }: { params: Promise<{ entryId: string }> }) {
  const { response } = await requirePermission(req, "registration.payments");
  if (response) return response;
  const { entryId } = await params;
  const db = (await clientPromise).db(dbName());
  const entry = (await db.collection("team_tournament_entries").findOne({ entryId })) as Doc | null;
  if (!entry) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  const scope = await requireResourceAccess(req, "club", String(entry.clubId));
  if (scope.response) return scope.response;

  const windows = (await db.collection("nomination_windows").find(
    { linkedTournamentId: String(entry.tournamentId), status: { $in: ["finalised", "ratified", "published"] } },
    { projection: { windowId: 1, title: 1, ageGroup: 1, status: 1 } },
  ).toArray()) as Doc[];
  const out = [];
  for (const w of windows) {
    const noms = (await db.collection("rep_nominations").find(
      { windowId: w.windowId, squadOrder: { $exists: true } },
      { projection: { memberId: 1, nomineeId: 1, nomineeType: 1, nomineeName: 1, squadOrder: 1, isShadow: 1, isReserve: 1 } },
    ).toArray()) as Doc[];
    const picked = pickPlayers(noms);
    const ids = picked.map((p) => p.memberId);
    const people = ids.length ? ((await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, "personalInfo.firstName": 1, "personalInfo.lastName": 1 } }).toArray()) as Doc[]) : [];
    const nameOf = new Map(people.map((m) => [String(m.memberId), `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim()]));
    out.push({
      windowId: w.windowId, title: w.title, ageGroup: w.ageGroup ?? null, status: w.status,
      players: picked.map((p) => ({ memberId: p.memberId, name: nameOf.get(p.memberId) || p.name, isReserve: p.isReserve })),
    });
  }
  return NextResponse.json({ squads: out });
}
