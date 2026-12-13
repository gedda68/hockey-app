// /api/admin/player-pool
//   GET  (no view)            offers I am part of: my own and my children's, my club's, or those of associations I look after
//   GET  ?view=associations   associations I can act for
//   GET  ?view=ageGroups&associationId=
//   GET  ?view=loaned&associationId=   players on loan to my association and their nomination state
//   GET  ?view=pools&associationId=&tier=&ageGroup=&gender=   each pool as its own list
//   GET  ?view=available&associationId=&tier=&ageGroup=&gender=   players in the pool at my level, for me to ask for
//   GET  ?view=tournaments&ageGroup=&season=
//   POST { memberId, ageGroup, tier, seasonYear? }         offer a player to the pool
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { userCanAccessAssociationResource, userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { guardianIdsFor, isMinor } from "@/lib/access/guardians";
import { ASSOC_STAFF, CLUB_STAFF } from "@/lib/transfers/access";
import { TIERS, type PoolOffer, type Tier } from "@/lib/pool/rules";
import { buildPools, LISTED } from "@/lib/pool/overview";
import { actorFor, ageGroupsFor, associationFor, createOffer, POOL, strip } from "@/lib/pool/service";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Other associations see a first name and last initial until the player has been accepted for a tournament. */
export function shownTo(o: PoolOffer, full: boolean): Record<string, unknown> {
  const revealed = full || ["awaiting_consent", "awaiting_payment", "loaned"].includes(o.status);
  const { memberName, ...rest } = o;
  return { ...rest, memberName: revealed ? memberName : `${o.firstName ?? ""} ${o.lastInitial ?? ""}.`.trim(), nameHidden: !revealed };
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const sp = new URL(request.url).searchParams;
  const view = sp.get("view");
  const staff = (ASSOC_STAFF as readonly string[]).includes(session.role);

  if (view === "associations") {
    if (!staff) return NextResponse.json({ associations: [] });
    const all = (await db.collection("associations").find({}, { projection: { associationId: 1, name: 1, level: 1 } }).sort({ name: 1 }).limit(400).toArray()) as Doc[];
    const mine: { id: string; name: string; level: number }[] = [];
    for (const a of all) if (await userCanAccessAssociationResource(session, String(a.associationId))) mine.push({ id: String(a.associationId), name: String(a.name ?? a.associationId), level: Number(a.level ?? 0) });
    return NextResponse.json({ associations: mine });
  }
  if (view === "ageGroups") {
    const id = String(sp.get("associationId") ?? "");
    return NextResponse.json({ ageGroups: await ageGroupsFor(db, id) });
  }
  if (view === "tournaments") {
    const today = new Date().toISOString().slice(0, 10);
    const g = sp.get("gender");
    const rows = (await db.collection("rep_tournaments").find({ ageGroup: String(sp.get("ageGroup") ?? ""), ...(g === "male" || g === "female" ? { gender: { $in: [g, "mixed"] } } : {}), ...(sp.get("season") ? { season: String(sp.get("season")) } : {}), startDate: { $gte: today } }, { projection: { tournamentId: 1, title: 1, startDate: 1, location: 1 } }).sort({ startDate: 1 }).limit(50).toArray()) as Doc[];
    return NextResponse.json({ tournaments: rows.map((t) => ({ tournamentId: t.tournamentId, title: t.title, startDate: t.startDate, location: t.location })) });
  }
  if (view === "pools") {
    // Every pool at my level as its own list: gender, age group and level kept apart, each player marked available or loaned.
    const id = String(sp.get("associationId") ?? "");
    if (!staff || !id || !(await userCanAccessAssociationResource(session, id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const me = (await db.collection("associations").findOne({ associationId: id }, { projection: { level: 1 } })) as Doc | null;
    const q: Doc = { status: { $in: LISTED }, associationLevel: Number(me?.level ?? 0) };
    if (TIERS.includes(sp.get("tier") as Tier)) q.tier = sp.get("tier");
    if (sp.get("ageGroup")) q.ageGroup = sp.get("ageGroup");
    if (sp.get("gender") === "male" || sp.get("gender") === "female") q.gender = sp.get("gender");
    const offers = (await db.collection(POOL).find(q).sort({ createdAt: -1 }).limit(1000).toArray()).map(strip) as unknown as PoolOffer[];
    const teams = (await db.collection("teams").find({ "roster.memberId": { $in: offers.map((o) => o.memberId) }, status: { $ne: "archived" } }, { projection: { name: 1, roster: 1 } }).limit(2000).toArray()) as Doc[];
    const byMember = new Map<string, { teamName: string; position: string }>();
    for (const t of teams) for (const r of (t.roster ?? []) as Doc[]) if (r?.memberId && !byMember.has(String(r.memberId))) byMember.set(String(r.memberId), { teamName: String(t.name ?? ""), position: String(r.position ?? r.positionName ?? "") });
    return NextResponse.json({ pools: buildPools(offers, byMember, id) });
  }
  if (view === "loaned") {
    // Players on loan to my association, and whether each has been nominated yet and where they can be.
    const id = String(sp.get("associationId") ?? "");
    if (!staff || !id || !(await userCanAccessAssociationResource(session, id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const rows = (await db.collection(POOL).find({ "request.associationId": id, status: "loaned" }).sort({ updatedAt: -1 }).limit(300).toArray()).map(strip) as unknown as PoolOffer[];
    const out = [];
    for (const o of rows) {
      const windows = (await db.collection("nomination_windows").find({ scopeType: "association", scopeId: id, category: "rep-team", ageGroup: o.ageGroup, seasonYear: o.seasonYear, status: { $in: ["open", "closed", "finalised", "ratified", "published"] } }, { projection: { windowId: 1, title: 1, status: 1, linkedTournamentId: 1 } }).limit(20).toArray()) as Doc[];
      const matching = windows.filter((w) => !w.linkedTournamentId || !o.request?.tournamentId || w.linkedTournamentId === o.request.tournamentId);
      const noms = (await db.collection("rep_nominations").find({ windowId: { $in: matching.map((w) => w.windowId) }, $or: [{ memberId: o.memberId }, { nomineeId: o.memberId }], status: { $nin: ["withdrawn"] } }, { projection: { windowId: 1, status: 1, isShadow: 1, isReserve: 1 } }).toArray()) as Doc[];
      out.push({ ...o, windows: matching.map((w) => ({ windowId: w.windowId, title: w.title, status: w.status, open: w.status === "open", nomination: noms.find((n) => n.windowId === w.windowId) ? { status: noms.find((n) => n.windowId === w.windowId)!.status, shadow: !!(noms.find((n) => n.windowId === w.windowId)!.isShadow || noms.find((n) => n.windowId === w.windowId)!.isReserve) } : null })) });
    }
    return NextResponse.json({ loaned: out });
  }
  if (view === "available") {
    const id = String(sp.get("associationId") ?? "");
    if (!staff || !id || !(await userCanAccessAssociationResource(session, id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const me = (await db.collection("associations").findOne({ associationId: id }, { projection: { level: 1 } })) as Doc | null;
    const q: Doc = { status: "in_pool", associationId: { $ne: id }, associationLevel: Number(me?.level ?? 0) };
    if (TIERS.includes(sp.get("tier") as Tier)) q.tier = sp.get("tier");
    if (sp.get("ageGroup")) q.ageGroup = sp.get("ageGroup");
    if (sp.get("gender") === "male" || sp.get("gender") === "female") q.gender = sp.get("gender");
    const rows = (await db.collection(POOL).find(q).sort({ createdAt: -1 }).limit(300).toArray()).map(strip) as unknown as PoolOffer[];
    return NextResponse.json({ offers: rows.map((o) => shownTo(o, false)) });
  }

  const rows = (await db.collection(POOL).find({}).sort({ createdAt: -1 }).limit(300).toArray()).map(strip) as unknown as PoolOffer[];
  const out: Record<string, unknown>[] = [];
  for (const o of rows) {
    const a = await actorFor(db, session, o);
    const clubMine = o.clubId && (CLUB_STAFF as readonly string[]).includes(session.role) ? await userCanAccessClubResource(session, o.clubId) : false;
    if (!(a.isOwner || a.isRequester || a.isPlayerSide || a.isOfferer || clubMine)) continue;
    out.push({ ...shownTo(o, a.isOwner || a.isPlayerSide || a.isOfferer || clubMine), you: { owner: a.isOwner, requester: a.isRequester, player: a.isPlayerSide, offerer: a.isOfferer } });
  }
  return NextResponse.json({ offers: out });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("members", "POST");
  if (areaDenied) return areaDenied;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as Doc;
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  const memberId = String(b.memberId || me || "");
  const member = memberId ? ((await db.collection("members").findOne({ memberId })) as Doc | null) : null;
  if (!member) return NextResponse.json({ error: "Player not found" }, { status: 404 });
  const tier = String(b.tier ?? "") as Tier;
  if (!TIERS.includes(tier)) return NextResponse.json({ error: "Choose city, state or national" }, { status: 400 });
  const ageGroup = String(b.ageGroup ?? "").trim();
  if (!ageGroup) return NextResponse.json({ error: "Choose the age group" }, { status: 400 });
  const clubId = String(member.membership?.clubId ?? member.clubId ?? "");
  const assoc = clubId ? await associationFor(db, clubId, tier) : null;

  const guardians = await guardianIdsFor(db, member);
  const self = !!me && (isMinor(member.personalInfo?.dateOfBirth) ? guardians.includes(me) : me === memberId);
  const assocStaff = !!assoc && (ASSOC_STAFF as readonly string[]).includes(session.role) && (await userCanAccessAssociationResource(session, assoc.associationId));
  const clubStaff = !!clubId && (CLUB_STAFF as readonly string[]).includes(session.role) && (await userCanAccessClubResource(session, clubId));
  if (!(self || assocStaff || clubStaff)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const r = await createOffer(db, { memberId, ageGroup, tier, seasonYear: String(b.seasonYear || new Date().getFullYear()), by: { userId: session.userId, name: session.name, via: assocStaff ? "association" : clubStaff ? "club" : "player", autoApprove: assocStaff } });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ offer: r.offer }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
