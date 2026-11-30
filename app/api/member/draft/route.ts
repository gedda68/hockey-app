// /api/member/draft
//   GET   the draft for you and your children: the window, your entry and rank (never other players'), any contract
//   POST  { action: "enter" | "withdraw" | "decline" | "hardship", memberId?, reason? }
// New players enter themselves (under-18s are entered by a parent or guardian). Families, established players and
// contracted players don't go through the draft.
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { childrenOf, guardianIdsFor } from "@/lib/access/guardians";
import { CONTRACTS, DRAFTS, ENTRIES, activeContract, audit, arrivalFor, newId, nowIso, relativeClubs, rerankDraft, settingsFor, tellPlayer } from "@/lib/draft/server";
import { ageOn, declineOpen, mayEnter, underAge, windowState } from "@/lib/draft/rules";
import type { Db } from "mongodb";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function associationOf(db: Db, member: Doc): Promise<string> {
  const clubRef = member.membership?.clubId;
  if (!clubRef) return "";
  const club = (await db.collection("clubs").findOne({ $or: [{ id: String(clubRef) }, { clubId: String(clubRef) }, { slug: String(clubRef) }] })) as Doc | null;
  return club?.parentAssociationId ? String(club.parentAssociationId) : "";
}

async function describe(db: Db, m: Doc, self: boolean) {
  const associationId = await associationOf(db, m);
  const base = { memberId: String(m.memberId), name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim(), self };
  if (!associationId) return { ...base, draft: null };
  const settings = await settingsFor(db, associationId);
  if (!settings.enabled) return { ...base, draft: null };
  const draft = (((await db.collection(DRAFTS).find({ associationId }).sort({ season: -1 }).limit(1).toArray()) as Doc[])[0]) ?? null;
  const [contract, entry, arrival, family] = await Promise.all([
    activeContract(db, base.memberId, associationId),
    draft ? (db.collection(ENTRIES).findOne({ draftId: draft.draftId, memberId: base.memberId, status: { $in: ["entered", "drafted", "declined", "exempt", "undrafted"] } }) as Promise<Doc | null>) : Promise.resolve(null),
    arrivalFor(db, base.memberId, associationId, draft ? Number(draft.nextSeason) : new Date().getFullYear(), settings.startSeason),
    relativeClubs(db, m),
  ]);
  const clubs = new Map(((await db.collection("clubs").find({ parentAssociationId: associationId }).project({ id: 1, name: 1 }).toArray()) as Doc[]).map((c) => [String(c.id), String(c.name ?? c.id)]));
  const under15 = underAge(m.personalInfo?.dateOfBirth, draft ? Number(draft.nextSeason) : new Date().getFullYear());
  return {
    ...base,
    draft: draft ? { season: draft.season, nextSeason: draft.nextSeason, status: draft.status, window: draft.window, windowState: windowState(new Date(), draft.window), declineDays: settings.declineDays, tiersCovered: settings.tiersCovered } : null,
    mustDraft: !contract && arrival.status === "new" && family.length === 0 && !under15,
    barredUntil: arrival.status === "barred_lower" ? arrival.barUntil : null,
    underFifteen: under15,
    exemptClubs: family.map((c) => clubs.get(c) ?? c),
    entry: entry ? { status: entry.status, tier: entry.tier ?? 1, rank: entry.rank ?? null, late: Boolean(entry.late), clubName: entry.clubId ? clubs.get(String(entry.clubId)) : null, draftedAt: entry.draftedAt ?? null, exemption: entry.exemption ? { status: entry.exemption.status, reason: entry.exemption.reason } : null, canDecline: entry.status === "drafted" && !!entry.draftedAt && declineOpen(String(entry.draftedAt), new Date(), settings.declineDays) } : null,
    contract: contract ? { clubName: clubs.get(contract.clubId) ?? contract.clubId, seasonsPlayed: contract.seasonsPlayed.length, seasonsRequired: contract.seasonsRequired } : null,
  };
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  if (!me) return NextResponse.json({ people: [] });
  const self = (await db.collection("members").findOne({ memberId: me })) as Doc | null;
  const kids = (await childrenOf(db, me)) as Doc[];
  const people = [];
  if (self) people.push(await describe(db, self, true));
  for (const k of kids) people.push(await describe(db, k, false));
  return NextResponse.json({ people: people.filter((p) => p.draft || (p as Doc).contract) });
}

async function POST_handler(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  if (!me) return NextResponse.json({ error: "No member record is linked to this login" }, { status: 400 });
  const b = (await request.json().catch(() => ({}))) as { action?: string; memberId?: string; reason?: string; tier?: number };
  const targetId = b.memberId && b.memberId !== me ? b.memberId : me;
  const target = (await db.collection("members").findOne({ memberId: targetId })) as Doc | null;
  if (!target) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  const isGuardian = targetId !== me && (await guardianIdsFor(db, target)).includes(me);
  if (targetId !== me && !isGuardian) return NextResponse.json({ error: "You aren't recorded as this person's guardian" }, { status: 403 });
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  const associationId = await associationOf(db, target);
  const settings = associationId ? await settingsFor(db, associationId) : null;
  if (!associationId || !settings?.enabled) return bad("There is no draft for your association", 404);
  const draft = (((await db.collection(DRAFTS).find({ associationId }).sort({ season: -1 }).limit(1).toArray()) as Doc[])[0]) ?? null;
  if (!draft) return bad("There is no draft yet", 404);
  const at = nowIso();
  const user = { userId: session.userId, email: session.email };
  const mine = (statuses: string[]) => db.collection(ENTRIES).findOne({ draftId: draft.draftId, memberId: targetId, status: { $in: statuses } }) as Promise<Doc | null>;

  switch (b.action) {
    case "enter": {
      const denial = mayEnter({ isSelf: targetId === me, isGuardian, isAdmin: false }, ageOn(target.personalInfo?.dateOfBirth, new Date()));
      if (denial) return bad(denial, 403);
      const state = windowState(new Date(), draft.window);
      if (state === "before") return bad(`The draft opens on ${draft.window.opens}`, 409);
      if (draft.status === "complete" && state !== "closed") return bad("This draft is complete", 409);
      if (await activeContract(db, targetId, associationId)) return bad("This player is contracted to a club, so doesn't go through the draft", 409);
      if (underAge(target.personalInfo?.dateOfBirth, Number(draft.nextSeason))) return bad("Players under 15 don't go through the draft", 409);
      const arrival = await arrivalFor(db, targetId, associationId, Number(draft.nextSeason), settings.startSeason);
      if (arrival.status === "established") return bad("This player has played here before, so doesn't need to be drafted", 409);
      if (arrival.status === "barred_lower") return bad(`This player joined in a lower division, so can't play the top divisions until the ${arrival.barUntil} season`, 409);
      const family = await relativeClubs(db, target);
      if (family.length) return bad("A parent, child or sibling is already at a club here, so this player can join that club without the draft", 409);
      if (await mine(["entered", "drafted", "exempt"])) return bad("Already entered", 409);
      const tier = Math.floor(Number(b.tier));
      if (!(tier >= 1 && tier <= settings.tiersCovered)) return bad(`Choose the division you are nominating for (1 to ${settings.tiersCovered})`);
      await db.collection(ENTRIES).insertOne({ entryId: newId("de"), draftId: draft.draftId, associationId, season: draft.season, memberId: targetId, tier, status: "entered", source: targetId === me ? "self" : "guardian", late: state === "closed", enteredAt: at, enteredBy: session.userId, lastClubId: target.membership?.clubId ?? null, scores: [], score: null, rank: null });
      await rerankDraft(db, draft.draftId);
      await tellPlayer(db, targetId, "You're in the draft", state === "closed" ? "You entered after the window closed, so clubs will be offered you one at a time." : `The draft is held on ${draft.window.draftDate}.`);
      await audit(user, "enter", targetId, "Player entered the draft", { late: state === "closed" }, associationId);
      return NextResponse.json({ ok: true, late: state === "closed" }, { status: 201 });
    }
    case "withdraw": {
      const e = await mine(["entered"]);
      if (!e) return bad("You're not waiting in the pool", 404);
      await db.collection(ENTRIES).updateOne({ entryId: e.entryId }, { $set: { status: "withdrawn", withdrawnAt: at } });
      await rerankDraft(db, draft.draftId);
      return NextResponse.json({ ok: true });
    }
    case "hardship": {
      const e = await mine(["entered"]);
      if (!e) return bad("Enter the draft first, then ask for an exemption", 404);
      const reason = String(b.reason ?? "").trim();
      if (reason.length < 20) return bad("Say why in a sentence or two (at least 20 characters)");
      await db.collection(ENTRIES).updateOne({ entryId: e.entryId }, { $set: { exemption: { status: "requested", reason: reason.slice(0, 1000), requestedBy: me, at } } });
      return NextResponse.json({ ok: true });
    }
    case "decline": {
      const e = await mine(["drafted"]);
      if (!e) return bad("There is no pick to decline", 404);
      if (!e.draftedAt || !declineOpen(String(e.draftedAt), new Date(), settings.declineDays)) return bad("The time to decline has passed", 409);
      await db.collection(ENTRIES).updateOne({ entryId: e.entryId }, { $set: { status: "declined", declinedAt: at } });
      await db.collection(CONTRACTS).updateOne({ memberId: targetId, associationId, clubId: e.clubId, status: "active" }, { $set: { status: "released", releasedAt: at, releaseReason: "declined by the player", needsReentry: true } });
      await audit(user, "decline", targetId, "Player declined their pick", undefined, associationId);
      return NextResponse.json({ ok: true });
    }
    default:
      return bad("Unknown action");
  }
}

export const POST = auditedRoute(POST_handler);
