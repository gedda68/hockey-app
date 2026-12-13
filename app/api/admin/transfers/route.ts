// /api/admin/transfers
//   GET   transfers I am part of: my own and my children's, or any involving a club or association I look after
//   POST  { memberId?, toClubId, reason? }  ask to move a player to another club
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { actorFor, clubByRef, mayRequest } from "@/lib/transfers/access";
import { AGE_CATEGORIES, isOpen, MIN_OVERRIDE, message, newTransferId, releaseDue, validateNew, windowProblem, type AgeCategory, type Transfer } from "@/lib/transfers/rules";
import { divisionOffered, divisionsOf, seasonYearNow } from "@/lib/transfers/secondClub";
import { playerOwing } from "@/lib/transfers/fees";
import { notifyMember } from "@/lib/exemptions/notify";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const TRANSFERS = "transfers";
const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest; };

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  if (new URL(request.url).searchParams.get("view") === "clubs") {
    const clubs = await db.collection("clubs").find({}, { projection: { id: 1, name: 1 } }).sort({ name: 1 }).limit(1000).toArray();
    return NextResponse.json({ clubs: clubs.map((c) => ({ id: c.id, name: c.name })).filter((c) => c.id && c.name) });
  }
  if (new URL(request.url).searchParams.get("view") === "divisions") {
    const c = await clubByRef(db, String(new URL(request.url).searchParams.get("clubId") ?? ""));
    const teams = c ? ((await db.collection("teams").find({ clubId: c.id }, { projection: { ageCategory: 1, division: 1, name: 1, grade: 1, status: 1 } }).toArray()) as Doc[]) : [];
    return NextResponse.json({ divisions: divisionsOf(teams) });
  }
  const rows = (await db.collection(TRANSFERS).find({}).sort({ createdAt: -1 }).limit(300).toArray()).map(strip) as unknown as Transfer[];
  const out = [];
  for (const t of rows) {
    const a = await actorFor(db, session, t);
    if (!(a.isRequester || a.isSource || a.isDestination || a.isAssociation)) continue;
    const owing = isOpen(t.status) ? await playerOwing(db, t.memberId, [t.fromClubId, t.fromAssociationId ?? "", t.associationId ?? ""]) : { cents: 0, to: [] };
    out.push({ ...t, owingCents: owing.cents, you: { requester: a.isRequester, source: a.isSource, destination: a.isDestination, association: a.isAssociation }, releaseDue: releaseDue(t) });
  }
  return NextResponse.json({ transfers: out });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("members", "POST");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as Doc;
  const db = (await clientPromise).db(dbName());
  const memberId = String(b.memberId || (await resolveSessionMemberId(db, session)) || "");
  const member = memberId ? ((await db.collection("members").findOne({ memberId })) as Doc | null) : null;
  if (!member) return NextResponse.json({ error: "Player not found" }, { status: 404 });
  const fromRef = String(member.membership?.clubId ?? member.clubId ?? "");
  const from = fromRef ? await clubByRef(db, fromRef) : null;
  const to = b.toClubId ? await clubByRef(db, String(b.toClubId)) : null;
  const problems = validateNew({ memberId, toClubId: to?.id ?? (b.toClubId ? "?" : undefined) }, from?.id);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  if (!to) return NextResponse.json({ error: "Club not found" }, { status: 404 });
  if (!(await mayRequest(db, session, member, from!.id, to.id))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const second = b.kind === "second_club";
  if (!second && await db.collection(TRANSFERS).findOne({ memberId, kind: { $ne: "second_club" }, status: { $in: ["requested", "awaiting_release", "awaiting_clearance"] } })) return NextResponse.json({ error: "This player already has a transfer in progress" }, { status: 409 });
  if (second) {
    const cat = String(b.ageCategory ?? "") as AgeCategory;
    if (!AGE_CATEGORIES.includes(cat)) return NextResponse.json({ error: "Choose junior, senior or masters" }, { status: 400 });
    const division = String(b.division ?? "").trim().slice(0, 80), grade = String(b.grade ?? "").trim().slice(0, 80);
    if (!division) return NextResponse.json({ error: "Choose the division the player will play in" }, { status: 400 });
    const season = seasonYearNow();
    if (await db.collection(TRANSFERS).findOne({ memberId, kind: "second_club", toClubId: to.id, ageCategory: cat, division, seasonYear: season, status: { $in: ["requested", "awaiting_release", "awaiting_payment", "completed"] } })) return NextResponse.json({ error: `There is already a request or permission for ${division} at that club this season` }, { status: 409 });
    const teams = (await db.collection("teams").find({ clubId: from!.id }, { projection: { teamId: 1, name: 1, ageCategory: 1, division: 1, grade: 1, status: 1 } }).toArray()) as Doc[];
    const clash = divisionOffered(teams, { ageCategory: cat, division, grade });
    if (clash) {
      const probe = { memberId, fromClubId: from!.id, toClubId: to.id, associationId: to.parentAssociationId as string | undefined, fromAssociationId: from!.parentAssociationId as string | undefined, requestedBy: session.userId } as Transfer;
      const isAssoc = (await actorFor(db, session, probe)).isAssociation;
      const why = String(b.overrideReason ?? "").trim();
      if (!(isAssoc && why.length >= MIN_OVERRIDE)) return NextResponse.json({ error: `${from!.name} already has a team in ${division}${grade ? ` (${grade})` : ""} (${clash.name}), so ${member.personalInfo?.firstName ?? "this player"} can't play it for another club. ${isAssoc ? `The association can allow it with a written reason of at least ${MIN_OVERRIDE} characters.` : "Ask the association if an exception is needed."}` }, { status: 409 });
      b.reason = `Association exception: ${why}`;
    }
    const nowIso = new Date().toISOString();
    const tr: Transfer = {
      transferId: newTransferId(), kind: "second_club", ageCategory: cat, division, ...(grade ? { grade } : {}), seasonYear: season, memberId, memberName: `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim(),
      fromClubId: from!.id, fromClubName: from!.name, toClubId: to.id, toClubName: to.name, ...(to.parentAssociationId ? { associationId: to.parentAssociationId } : {}),
      fromAssociationId: from!.parentAssociationId && from!.parentAssociationId !== to.parentAssociationId ? from!.parentAssociationId : undefined, requiresClearance: false, clearanceAssociations: [], clearedBy: [], status: "requested", requestedBy: session.userId, ...(session.name ? { requestedByName: session.name } : {}),
      ...(b.reason ? { reason: String(b.reason).slice(0, 500) } : {}), steps: [{ action: "requested", by: session.userId, at: nowIso }], createdAt: nowIso, updatedAt: nowIso,
    };
    await db.collection(TRANSFERS).insertOne({ ...tr });
    await notifyMember(db, memberId, { key: `${tr.transferId}:requested`, type: "transfer", link: "/admin/transfers", clubId: from!.id, ...message("requested", tr) });
    return NextResponse.json({ transfer: tr }, { status: 201 });
  }

  const fromAssocId = from!.parentAssociationId as string | undefined;
  const assocIds = [...new Set([to.parentAssociationId, fromAssocId].filter((x): x is string => !!x))];
  const assocs = (await db.collection("associations").find({ associationId: { $in: assocIds } }).toArray()) as Doc[];
  for (const a of assocs) {
    const st = (a.settings ?? {}) as Doc;
    const wp = windowProblem({ transferOpen: st.transferRegistrationOpenDate, transferClose: st.transferRegistrationCloseDate, regOpen: st.registrationOpenDate, regClose: st.registrationCloseDate }, new Date(), assocs.length > 1 ? `${a.name ?? "An association"}'s` : "The");
    if (wp) return NextResponse.json({ error: wp }, { status: 409 });
  }
  const clearanceAssociations = assocs.filter((a) => (a.settings as Doc | undefined)?.requiresClearance === true).map((a) => String(a.associationId));

  const now = new Date().toISOString();
  const t: Transfer = {
    transferId: newTransferId(), memberId, memberName: `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim(),
    fromClubId: from!.id, fromClubName: from!.name, toClubId: to.id, toClubName: to.name, ...(to.parentAssociationId ? { associationId: to.parentAssociationId } : {}),
    fromAssociationId: fromAssocId && fromAssocId !== to.parentAssociationId ? fromAssocId : undefined, requiresClearance: clearanceAssociations.length > 0, clearanceAssociations, clearedBy: [], status: "requested", requestedBy: session.userId, ...(session.name ? { requestedByName: session.name } : {}),
    ...(b.reason ? { reason: String(b.reason).slice(0, 500) } : {}), steps: [{ action: "requested", by: session.userId, at: now }], createdAt: now, updatedAt: now,
  };
  await db.collection(TRANSFERS).insertOne({ ...t });
  await notifyMember(db, memberId, { key: `${t.transferId}:requested`, type: "transfer", link: "/admin/transfers", clubId: from!.id, ...message("requested", t) });
  return NextResponse.json({ transfer: t }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);
