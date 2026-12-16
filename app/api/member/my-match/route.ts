// GET /api/member/my-match?fixtureId=   the signed-in umpire's own page for one match they are appointed to:
// teams, time, venue, role, the other umpires, their own pay for it, and the state of their report.
// Only the signed-in person's own pay is returned, and only names (no contact details) for the other umpires.
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { umpireIdKeysFromRegister } from "@/lib/member/umpireSelfService";
import { resolveUmpireDisplayMap } from "@/lib/officiating/resolveUmpireDisplay";
import { MATCH_REPORTS_COLLECTION } from "@/lib/officiating/matchReport";
import { buildMyMatch } from "@/lib/officiating/myMatch";
import { APP_URL } from "@/lib/email/client";

export async function GET(request: NextRequest) {
  const session = await getSession();
  const memberId = session?.memberId?.trim();
  if (!session || !memberId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const fixtureId = request.nextUrl.searchParams.get("fixtureId")?.trim();
  if (!fixtureId) return NextResponse.json({ error: "Which match?" }, { status: 400 });

  const db = (await clientPromise).db();
  const regs = await db.collection("association_official_register").find({ memberId, isActive: { $ne: false } }).project({ umpireNumber: 1 }).toArray();
  const ids = umpireIdKeysFromRegister(memberId, regs);
  const fixture = await db.collection("league_fixtures").findOne({ fixtureId, umpires: { $elemMatch: { umpireId: { $in: [...ids] } } } });
  if (!fixture) return NextResponse.json({ error: "You aren't appointed to this match." }, { status: 404 });
  const slots = (fixture.umpires ?? []) as { umpireId?: string }[];
  const mySlot = slots.find((s) => s?.umpireId && ids.has(String(s.umpireId)))!;

  const teamIds = [String(fixture.homeTeamId ?? ""), String(fixture.awayTeamId ?? "")].filter(Boolean);
  const teams = teamIds.length ? await db.collection("teams").find({ teamId: { $in: teamIds } }).project({ teamId: 1, name: 1, displayName: 1 }).toArray() : [];
  const teamName = (id: string) => { const t = teams.find((x) => String(x.teamId) === id); return String(t?.displayName ?? t?.name ?? "TBC"); };

  const assocId = String(fixture.owningAssociationId ?? "");
  const names = await resolveUmpireDisplayMap(db, assocId, slots.map((s) => String(s.umpireId ?? "")));
  const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId: fixture.seasonCompetitionId }, { projection: { displayName: 1, competitionName: 1 } });
  const venue = fixture.venueId ? await db.collection("association_venues").findOne({ venueId: fixture.venueId, associationId: assocId }, { projection: { address: 1, pitches: 1 } }) : null;
  const a = venue?.address as Record<string, string> | undefined;
  const pitch = ((venue?.pitches ?? []) as { pitchId: string; label?: string }[]).find((p) => p.pitchId === fixture.pitchId);

  const reg = await db.collection("association_official_register").find({ memberId }, { projection: { umpireNumber: 1 } }).toArray();
  const mine = [...new Set([memberId, String(session.userId ?? ""), ...reg.map((r) => String(r.umpireNumber ?? ""))].filter(Boolean))];
  const payLines = await db.collection("umpire_match_payment_lines").find({ fixtureId, $or: [{ payeePersonId: { $in: mine } }, { umpireId: { $in: mine } }] }, { projection: { _id: 0, amountCents: 1, currency: 1, status: 1 } }).limit(10).toArray();
  const report = await db.collection(MATCH_REPORTS_COLLECTION).findOne({ authorMemberId: memberId, fixtureId }, { projection: { _id: 0, status: 1 } });

  const view = buildMyMatch({
    fixture: fixture as never, mySlot: mySlot as never, teamName, umpireName: (id) => names.get(id)?.displayName ?? "Umpire",
    competition: String(sc?.displayName || sc?.competitionName || ""), payLines: payLines as never, report,
    pitchLabel: pitch?.label, address: a ? [a.street, a.suburb, a.city].filter(Boolean).join(", ") : "", url: `${APP_URL}/my-umpiring/match/${encodeURIComponent(fixtureId)}`,
  });
  return NextResponse.json({ match: view, seasonCompetitionId: String(fixture.seasonCompetitionId) });
}
