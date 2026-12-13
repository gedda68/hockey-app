// PATCH /api/admin/player-pool/[id]  { action, note?, feeCents?, associationId?, tournamentId? }
//   approve | decline_offer (player's association) · withdraw_offer · request | withdraw_request (association at the same level)
//   recall (player's association, 7+ days before the tournament) | cancel_exceptional (injury, illness; fee refunded)
//   release | refuse_release (player's association) · accept | decline (asking association) · consent | decline_consent (player or parent)
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { userCanAccessAssociationResource } from "@/lib/auth/resourceAccessDb";
import { ACTIONS, applyAction, message, sameLevel, type Action, type PoolOffer } from "@/lib/pool/rules";
import { actorFor, createPoolFeePayment, endLoan, grantLoan, POOL } from "@/lib/pool/service";
import { notifyMember } from "@/lib/exemptions/notify";
import { notifyAssociation } from "@/lib/finance/fines";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
// Who else hears about each step, besides the player.
const TELL_OWNER = ["requested", "accepted", "declined", "request_withdrawn", "consent_declined", "cancelled"], TELL_REQUESTER = ["released", "release_refused", "completed", "offer_withdrawn", "consent_declined", "recalled", "cancelled"];

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const areaDenied = await areaGuard("members", "PATCH");
  if (areaDenied) return areaDenied;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const b = (await request.json().catch(() => ({}))) as Doc;
  if (!ACTIONS.includes(b.action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const o = (await db.collection(POOL).findOne({ poolId: id })) as unknown as PoolOffer | null;
  if (!o) return NextResponse.json({ error: "Offer not found" }, { status: 404 });
  const action = b.action as Action;

  let input: Parameters<typeof applyAction>[3] = { note: b.note, feeCents: Number(b.feeCents) || 0 };
  let requesterId: string | undefined;
  if (action === "request") {
    requesterId = String(b.associationId ?? "");
    const ra = requesterId ? ((await db.collection("associations").findOne({ associationId: requesterId })) as Doc | null) : null;
    if (!ra || !(await userCanAccessAssociationResource(session, requesterId))) return NextResponse.json({ error: "Choose the association you are asking for" }, { status: 403 });
    if (!sameLevel({ associationId: requesterId, level: Number(ra.level ?? 0) }, { associationId: o.associationId, level: o.associationLevel })) return NextResponse.json({ error: "Players can only go to an association at the same level" }, { status: 409 });
    // The tournament comes from our own records, never from the browser, so the date can't be changed to dodge the notice rule.
    const t = (await db.collection("rep_tournaments").findOne({ tournamentId: String(b.tournamentId ?? "") })) as Doc | null;
    if (!t) return NextResponse.json({ error: "Choose the tournament the player is needed for" }, { status: 400 });
    if (String(t.ageGroup) !== o.ageGroup) return NextResponse.json({ error: `That tournament is for ${t.ageGroup}, not ${o.ageGroup}` }, { status: 409 });
    input = { ...input, requesterAssociationId: requesterId, requesterName: String(ra.name ?? requesterId), tournament: { tournamentId: String(t.tournamentId), title: String(t.title), startDate: String(t.startDate), gender: String(t.gender ?? "") } };
  }
  const actor = await actorFor(db, session, o, requesterId);
  const applied = applyAction(o, action, actor, input);
  if (!applied.ok) return NextResponse.json({ error: applied.error }, { status: applied.status });

  const now = new Date();
  // Taking a player back or cancelling gives the fee back first; if that fails nothing else changes.
  if (applied.effect === "revoke") {
    const ended = await endLoan(db, o, session.userId, String(b.note ?? "").slice(0, 150));
    if (!ended.ok) return NextResponse.json({ error: ended.error }, { status: ended.status });
  }
  const res = await db.collection(POOL).updateOne({ poolId: id, status: o.status }, { $set: { ...applied.patch, updatedAt: now.toISOString() }, ...(applied.unsetRequest ? { $unset: { request: "" } } : {}), $push: { steps: applied.step } } as never);
  if (!res.modifiedCount) return NextResponse.json({ error: "This changed while you were working. Reload and try again." }, { status: 409 });

  const after = { ...o, ...applied.patch, ...(applied.unsetRequest ? { request: undefined } : {}) } as PoolOffer;
  const shown = applied.unsetRequest ? o : after; // wording for a step that clears the request still names the association that asked
  if (applied.effect === "grant") await grantLoan(db, after, now);
  if (applied.effect === "fee") {
    const paymentId = await createPoolFeePayment(db, after, Number(after.releaseFeeCents ?? 0), now);
    await db.collection(POOL).updateOne({ poolId: id }, { $set: { feePaymentId: paymentId } });
  }
  const msg = message(applied.notify, { ...shown, releaseFeeCents: after.releaseFeeCents ?? o.releaseFeeCents }, applied.step.note);
  await notifyMember(db, o.memberId, { key: `${id}:${applied.notify}:${now.getTime()}`, type: "player-pool", link: "/admin/player-pool", clubId: o.clubId, ...msg }).catch(() => undefined);
  const req = shown.request;
  if (TELL_OWNER.includes(applied.notify)) await notifyAssociation(db, o.associationId, { kind: "pool", ...msg, link: "/admin/player-pool", refId: `${id}-${applied.notify}-${now.getTime()}`, now });
  if (req && TELL_REQUESTER.includes(applied.notify)) await notifyAssociation(db, req.associationId, { kind: "pool", ...msg, link: "/admin/player-pool", refId: `${id}-${applied.notify}-${now.getTime()}`, now });
  return NextResponse.json({ ok: true, status: applied.patch.status ?? o.status });
}
export const PATCH = auditedRoute(PATCH_handler);
