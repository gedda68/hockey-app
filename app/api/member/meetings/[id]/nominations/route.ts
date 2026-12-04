/**
 * GET   /api/member/meetings/[id]/nominations              → nominations I'm part of (as nominee, nominator or seconder)
 * POST  /api/member/meetings/[id]/nominations              { positionId, nomineeId, seconderId } — I nominate someone (I'm the nominator)
 * PATCH /api/member/meetings/[id]/nominations              { nominationId, action: "consent" | "decline" | "second" | "withdraw" }
 *   consent / decline — the nominee's written consent;  second — the seconder confirms;  withdraw — the nominator or nominee withdraws
 * Eligibility isn't shown to members until the Returning Officer has run the check; then only "Not eligible", never why.
 */
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { memberContext, invitedMeetings } from "@/lib/meetings/audience";
import { NOMINATIONS } from "@/lib/meetings/server";
import { submitNomination, isValid, type NominationDoc } from "@/lib/meetings/nominate";
import { NOT_ELIGIBLE_MESSAGE } from "@/lib/meetings/meetings";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_r: NextRequest, { params }: Ctx) {
  try {
    const c = await memberContext();
    if (!c) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const id = (await params).id;
    const m = (await invitedMeetings(c.db, c.refs, true)).find((x) => x.meetingId === id);
    if (!m) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    const noms = (await c.db.collection(NOMINATIONS).find({ meetingId: id, status: "active", $or: [{ nomineeId: c.me }, { nominatorId: c.me }, { seconderId: c.me }] }, { projection: { _id: 0 } }).toArray()) as unknown as NominationDoc[];
    return NextResponse.json({
      nominations: noms.map((n) => ({
        nominationId: n.nominationId, positionId: n.positionId, position: m.positions.find((p) => p.positionId === n.positionId)?.title ?? "",
        nomineeId: n.nomineeId, nomineeName: n.nomineeName, nominatorName: n.nominatorName, seconderName: n.seconderName,
        consent: n.consent, seconded: n.seconded, iAm: { nominee: n.nomineeId === c.me, nominator: n.nominatorId === c.me, seconder: n.seconderId === c.me },
        notice: m.eligibilityCheckedAt && n.eligibility && !n.eligibility.eligible && (n.nomineeId === c.me || n.nominatorId === c.me) ? NOT_ELIGIBLE_MESSAGE : null,
        valid: isValid(n),
      })),
    });
  } catch (e) {
    console.error("member nominations error:", e);
    return NextResponse.json({ nominations: [] });
  }
}

async function POST_handler(request: NextRequest, { params }: Ctx) {
  try {
    const c = await memberContext();
    if (!c) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const id = (await params).id;
    const m = (await invitedMeetings(c.db, c.refs)).find((x) => x.meetingId === id);
    if (!m) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const r = await submitNomination(c.db, m, { positionId: String(b.positionId ?? ""), nomineeId: String(b.nomineeId ?? ""), nominatorId: c.me, seconderId: String(b.seconderId ?? ""), route: "notified", asManager: false, by: c.me });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    // Never reveal eligibility here: the nominee and seconder are asked to respond, and the Returning Officer checks later.
    return NextResponse.json({ ok: true, nominationId: r.nomination.nominationId }, { status: 201 });
  } catch (e) {
    console.error("member nominate error:", e);
    return NextResponse.json({ error: "Failed to send the nomination" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);

async function PATCH_handler(request: NextRequest, { params }: Ctx) {
  try {
    const c = await memberContext();
    if (!c) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const id = (await params).id;
    const m = (await invitedMeetings(c.db, c.refs)).find((x) => x.meetingId === id);
    if (!m) return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    if (m.resultsDeclaredAt) return NextResponse.json({ error: "Results have been declared" }, { status: 409 });
    const b = (await request.json().catch(() => ({}))) as { nominationId?: string; action?: string };
    const n = (await c.db.collection(NOMINATIONS).findOne({ nominationId: String(b.nominationId ?? ""), meetingId: id, status: "active" })) as unknown as NominationDoc | null;
    if (!n) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });
    const set: Record<string, unknown> = {};
    if (b.action === "consent" && n.nomineeId === c.me) { set.consent = "given"; set.consentAt = new Date().toISOString(); }
    else if (b.action === "decline" && n.nomineeId === c.me) { set.consent = "declined"; set.status = "withdrawn"; }
    else if (b.action === "second" && n.seconderId === c.me) { set.seconded = true; set.secondedAt = new Date().toISOString(); }
    else if (b.action === "withdraw" && (n.nominatorId === c.me || n.nomineeId === c.me)) { set.status = "withdrawn"; set.withdrawnAt = new Date().toISOString(); }
    else return NextResponse.json({ error: "That isn't something you can do for this nomination" }, { status: 403 });
    await c.db.collection(NOMINATIONS).updateOne({ nominationId: n.nominationId }, { $set: set });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("member nomination patch error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
export const PATCH = auditedRoute(PATCH_handler);
