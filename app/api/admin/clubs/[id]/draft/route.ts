// /api/admin/clubs/[id]/draft  — the club's side of its association's player draft.
//   GET   the draft, the ranked pool, the club's picks, trades, offers and contracts
//   POST  { action: "pick", pickNo, memberId } | { action: "pass", pickNo }
//         { action: "propose", toClubId, fromGives: number[], toGives: number[], note? }   offer a pick trade (no cash)
//         { action: "respond", tradeId, decision: "accept"|"reject"|"cancel" }              the other club answers, or the proposer withdraws
//         { action: "offer", entryId, decision: "accept"|"pass" }                           a late arrival offered to this club
//         { action: "release", contractId, reason? }                                         let a contracted player go
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { CLUB_STAFF, clubByRef } from "@/lib/transfers/access";
import { isMinor } from "@/lib/access/guardians";
import { CONTRACTS, DRAFTS, ENTRIES, TRADES, audit, makePick, newId, nowIso, settingsFor, signPlayer, strip, tellPlayer } from "@/lib/draft/server";
import { nextOffer, onTheClock, releaseContract, validateTrade, type Contract, type DraftPick } from "@/lib/draft/rules";
import type { Db } from "mongodb";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Params = { params: Promise<{ id: string }> };

async function ctx(clubRef: string) {
  const session = await getSession();
  if (!session) return { response: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  if (!(CLUB_STAFF as readonly string[]).includes(session.role)) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as const;
  const db = (await clientPromise).db(dbName());
  const club = await clubByRef(db, clubRef);
  if (!club) return { response: NextResponse.json({ error: "Club not found" }, { status: 404 }) } as const;
  const clubId = String(club.id ?? club.clubId);
  if (!(await userCanAccessClubResource(session, clubId))) return { response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) } as const;
  const associationId = club.parentAssociationId ? String(club.parentAssociationId) : "";
  if (!associationId) return { response: NextResponse.json({ error: "This club isn't in an association" }, { status: 404 }) } as const;
  return { db, session, clubId, associationId } as const;
}

const display = (m: Doc | undefined) => `${m?.personalInfo?.preferredName || m?.personalInfo?.firstName || ""} ${m?.personalInfo?.lastName ?? ""}`.trim() || "Unknown";

async function currentDraft(db: Db, associationId: string): Promise<Doc | null> {
  const rows = (await db.collection(DRAFTS).find({ associationId }).sort({ season: -1 }).limit(1).toArray()) as Doc[];
  return rows[0] ?? null;
}

export async function GET(_request: NextRequest, { params }: Params) {
  const { id: ref } = await params;
  const denied = await areaGuard("teams", "GET");
  if (denied) return denied;
  const c = await ctx(ref);
  if ("response" in c) return c.response;
  const { db, clubId, associationId } = c;
  const settings = await settingsFor(db, associationId);
  const draft = await currentDraft(db, associationId);
  const clubs = (await db.collection("clubs").find({ parentAssociationId: associationId }).project({ id: 1, name: 1 }).toArray()) as Doc[];
  const name = Object.fromEntries(clubs.map((x) => [String(x.id), String(x.name ?? x.id)]));
  if (!draft || !settings.enabled) return NextResponse.json({ enabled: settings.enabled, draft: null, clubs: clubs.map((x) => ({ id: String(x.id), name: name[String(x.id)] })), contracts: [] });
  const rows = (await db.collection(ENTRIES).find({ draftId: draft.draftId, status: { $in: ["entered", "drafted"] } }).toArray()) as Doc[];
  const members = new Map(((await db.collection("members").find({ memberId: { $in: rows.map((r) => r.memberId) } }).project({ memberId: 1, personalInfo: 1 }).toArray()) as Doc[]).map((m) => [String(m.memberId), m]));
  const pool = rows
    .map((e) => ({ entryId: e.entryId, memberId: e.memberId, name: display(members.get(String(e.memberId))), minor: isMinor(members.get(String(e.memberId))?.personalInfo?.dateOfBirth), tier: e.tier ?? 1, rank: e.rank ?? null, score: e.score ?? null, status: e.status, late: Boolean(e.late), clubName: e.clubId ? name[String(e.clubId)] : undefined, offeredToMe: e.offer?.clubId === clubId }))
    .sort((a, b) => a.tier - b.tier || (a.rank ?? 1e9) - (b.rank ?? 1e9));
  const trades = ((await db.collection(TRADES).find({ draftId: draft.draftId, $or: [{ fromClubId: clubId }, { toClubId: clubId }] }).sort({ createdAt: -1 }).toArray()) as Doc[]).map((t) => strip(t)!);
  const contracts = (await db.collection(CONTRACTS).find({ clubId, status: "active" }).toArray()) as Doc[];
  const cm = new Map(((await db.collection("members").find({ memberId: { $in: contracts.map((x) => x.memberId) } }).project({ memberId: 1, personalInfo: 1 }).toArray()) as Doc[]).map((m) => [String(m.memberId), m]));
  const picks = ((draft.picks ?? []) as DraftPick[]).map((p) => ({ ...p, ownerName: name[p.ownerClubId], originalName: name[p.originalClubId], memberName: p.memberId ? display(members.get(String(p.memberId))) : undefined }));
  return NextResponse.json({
    enabled: true, settings, clubs: clubs.map((x) => ({ id: String(x.id), name: name[String(x.id)] })), clubId,
    draft: { draftId: draft.draftId, season: draft.season, nextSeason: draft.nextSeason, status: draft.status, window: draft.window, lottery: draft.lottery, picks, onTheClock: onTheClock((draft.picks ?? []) as DraftPick[]), clockStartedAt: draft.clockStartedAt ?? null },
    pool, trades, contracts: contracts.map((x) => ({ contractId: x.contractId, memberId: x.memberId, name: display(cm.get(String(x.memberId))), startedSeason: x.startedSeason, seasonsPlayed: x.seasonsPlayed, seasonsRequired: x.seasonsRequired })),
  });
}

async function POST_handler(request: NextRequest, { params }: Params) {
  const { id: ref } = await params;
  const denied = await areaGuard("teams", "POST");
  if (denied) return denied;
  const c = await ctx(ref);
  if ("response" in c) return c.response;
  const { db, session, clubId, associationId } = c;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const settings = await settingsFor(db, associationId);
  if (!settings.enabled) return NextResponse.json({ error: "The draft isn't switched on for this association" }, { status: 409 });
  const draft = await currentDraft(db, associationId);
  if (!draft) return NextResponse.json({ error: "There is no draft yet" }, { status: 404 });
  const at = nowIso();
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const user = { userId: session.userId, email: session.email };

  switch (b.action) {
    case "pick": {
      const r = await makePick(db, draft, settings, Number(b.pickNo), clubId, String(b.memberId ?? ""), String(session.userId));
      if (r) return typeof r === "string" ? bad(r) : bad(r.error, r.status);
      await audit(user, "pick", draft.draftId, `Pick ${b.pickNo} made`, { pickNo: b.pickNo, clubId, memberId: b.memberId }, associationId);
      return NextResponse.json({ ok: true });
    }
    case "pass": {
      if (draft.status !== "live") return bad("The draft isn't running", 409);
      const clock = onTheClock((draft.picks ?? []) as DraftPick[]);
      if (!clock || clock.pickNo !== Number(b.pickNo) || clock.ownerClubId !== clubId) return bad("That pick isn't yours on the clock", 409);
      const picks = (draft.picks as DraftPick[]).map((p) => (p.pickNo === clock.pickNo ? { ...p, passed: true } : p));
      await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { picks, clockStartedAt: at, updatedAt: at } });
      return NextResponse.json({ ok: true });
    }
    case "propose": {
      const t = { fromClubId: clubId, toClubId: String(b.toClubId ?? ""), fromGives: ((b.fromGives ?? []) as unknown[]).map(Number), toGives: ((b.toGives ?? []) as unknown[]).map(Number) };
      const stage = draft.status === "live" ? "live" : draft.status === "complete" ? "complete" : "before";
      const err = validateTrade(t, (draft.picks ?? []) as DraftPick[], stage);
      if (err) return bad(err, 409);
      if (!(await db.collection("clubs").findOne({ id: t.toClubId, parentAssociationId: associationId }))) return bad("Choose a club in this association");
      const trade = { tradeId: newId("dt"), draftId: draft.draftId, associationId, ...t, status: "proposed", note: typeof b.note === "string" ? b.note.slice(0, 300) : "", proposedBy: session.userId, createdAt: at };
      await db.collection(TRADES).insertOne({ ...trade });
      await audit(user, "trade_proposed", trade.tradeId, "Pick trade proposed", t, associationId);
      return NextResponse.json({ tradeId: trade.tradeId }, { status: 201 });
    }
    case "respond": {
      const t = (await db.collection(TRADES).findOne({ tradeId: String(b.tradeId ?? ""), draftId: draft.draftId })) as Doc | null;
      if (!t) return bad("Trade not found", 404);
      if (b.decision === "cancel") {
        if (t.fromClubId !== clubId || !["proposed", "accepted"].includes(t.status)) return bad("Only the proposing club can withdraw an open trade", 409);
        await db.collection(TRADES).updateOne({ tradeId: t.tradeId }, { $set: { status: "cancelled", decidedAt: at } });
        return NextResponse.json({ ok: true });
      }
      if (t.toClubId !== clubId || t.status !== "proposed") return bad("This trade isn't waiting for your answer", 409);
      if (b.decision === "reject") { await db.collection(TRADES).updateOne({ tradeId: t.tradeId }, { $set: { status: "rejected", decidedAt: at } }); return NextResponse.json({ ok: true }); }
      if (b.decision !== "accept") return bad("Accept or reject");
      await db.collection(TRADES).updateOne({ tradeId: t.tradeId }, { $set: { status: "accepted", acceptedBy: session.userId, acceptedAt: at } });
      return NextResponse.json({ ok: true, next: "The association approves the trade before it takes effect" });
    }
    case "offer": {
      const e = (await db.collection(ENTRIES).findOne({ entryId: String(b.entryId ?? ""), draftId: draft.draftId, "offer.clubId": clubId, status: "entered" })) as Doc | null;
      if (!e) return bad("No offer for that player", 404);
      if (b.decision === "accept") {
        await signPlayer(db, draft, e, clubId, settings, { by: String(session.userId) });
        const order = (draft.order ?? []) as string[];
        await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { supplementaryCursor: (order.indexOf(clubId) + 1) % Math.max(1, order.length), updatedAt: at } });
        await audit(user, "late_signed", e.entryId, "Late arrival signed", { clubId }, associationId);
        return NextResponse.json({ ok: true });
      }
      const passedBy = [...((e.passedBy ?? []) as string[]), clubId];
      const nxt = nextOffer((draft.order ?? []) as string[], Number(draft.supplementaryCursor ?? 0), passedBy);
      await db.collection(ENTRIES).updateOne({ entryId: e.entryId }, { $set: { passedBy, offer: nxt ? { clubId: nxt, at } : null, ...(nxt ? {} : { status: "undrafted" }) } });
      return NextResponse.json({ ok: true, offeredTo: nxt });
    }
    case "release": {
      const k = (await db.collection(CONTRACTS).findOne({ contractId: String(b.contractId ?? ""), clubId })) as Doc | null;
      if (!k) return bad("Contract not found", 404);
      const r = releaseContract(k as unknown as Contract);
      if (!r.reenters) return bad("Only an active contract can be released", 409);
      await db.collection(CONTRACTS).updateOne({ contractId: k.contractId }, { $set: { status: "released", releasedAt: at, releasedBy: session.userId, releaseReason: typeof b.reason === "string" ? b.reason.slice(0, 300) : "", needsReentry: true } });
      await tellPlayer(db, String(k.memberId), "Contract released", "Your club has released you. You'll go back into the next draft.");
      await audit(user, "release", k.contractId, "Contract released by the club", undefined, associationId);
      return NextResponse.json({ ok: true });
    }
    default:
      return bad("Unknown action");
  }
}

export const POST = auditedRoute(POST_handler);
