// PATCH /api/admin/transfers/[id]  { action, note?, ground? }
//   accept | decline (new club) · release | refuse_release (old club) · override_release | deem_release | clear | refuse_clearance (association) · withdraw (player)
// The last approval moves the player to the new club and records the move in their history.
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { actorFor } from "@/lib/transfers/access";
import { APPROVALS, applyAction, message, type Action, type Transfer } from "@/lib/transfers/rules";
import { playerOwing } from "@/lib/transfers/fees";
import { createReleaseFeePayment, endSecondClub, grantSecondClub, nextSecondClubMatch } from "@/lib/transfers/secondClub";
import { notifyMember } from "@/lib/exemptions/notify";
import { TRANSFERS } from "../route";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ACTIONS: Action[] = ["accept", "decline", "release", "refuse_release", "override_release", "deem_release", "clear", "refuse_clearance", "withdraw", "recall", "cancel_exceptional"];

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const areaDenied = await areaGuard("members", "PATCH");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const b = (await request.json().catch(() => ({}))) as Doc;
  if (!ACTIONS.includes(b.action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const t = (await db.collection(TRANSFERS).findOne({ transferId: id })) as unknown as Transfer | null;
  if (!t) return NextResponse.json({ error: "Transfer not found" }, { status: 404 });
  const actor = await actorFor(db, session, t);
  const owing = APPROVALS.includes(b.action) ? await playerOwing(db, t.memberId, [t.fromClubId, t.fromAssociationId ?? "", t.associationId ?? ""]) : { cents: 0, to: [] };
  const owedNames = owing.to.length ? [...(t.fromClubId && owing.to.includes(t.fromClubId) ? [t.fromClubName ?? "the old club"] : []), ...(owing.to.some((x) => x !== t.fromClubId) ? ["an association"] : [])].join(" and ") : undefined;
  const applied = applyAction(t, b.action, actor, { note: b.note, ground: b.ground, feeCents: Number.isFinite(Number(b.feeCents)) ? Math.round(Number(b.feeCents)) : 0, owingCents: owing.cents, owingTo: owedNames, ...(b.action === "recall" ? { nextMatchStart: await nextSecondClubMatch(db, t) } : {}) });
  if (!applied.ok) return NextResponse.json({ error: applied.error }, { status: applied.status });

  if (applied.effect === "revoke") {
    const ended = await endSecondClub(db, t, session.userId, String(b.note ?? "").slice(0, 150));
    if (!ended.ok) return NextResponse.json({ error: ended.error }, { status: ended.status });
  }
  const now = new Date().toISOString();
  const set: Doc = { ...applied.patch, updatedAt: now };
  // A refusal is overruled by clearing it; a fresh release waits from now.
  const unset: Doc = ["awaiting_clearance", "completed"].includes(String(applied.patch.status)) ? { refusal: "" } : {};
  const res = await db.collection(TRANSFERS).updateOne({ transferId: id, status: t.status }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $push: { steps: applied.step } } as never);
  if (!res.modifiedCount) return NextResponse.json({ error: "The transfer changed while you were working. Reload and try again." }, { status: 409 });

  if (applied.effect === "move") {
    // Old-club team places end with the move; the new club's registrar places the player in a new team.
    const old = (await db.collection("teams").find({ clubId: t.fromClubId, "roster.memberId": t.memberId }, { projection: { teamId: 1 } }).toArray()) as Doc[];
    if (old.length) {
      await db.collection("teams").updateMany({ clubId: t.fromClubId, "roster.memberId": t.memberId }, { $pull: { roster: { memberId: t.memberId } } } as never);
      await db.collection(TRANSFERS).updateOne({ transferId: id }, { $set: { removedFromTeams: old.map((x) => String(x.teamId)) } });
    }
    const m = (await db.collection("members").findOne({ memberId: t.memberId })) as Doc | null;
    if (m) {
      await db.collection("members").updateOne({ memberId: t.memberId }, {
        $set: { "membership.clubId": t.toClubId, ...(m.clubId ? { clubId: t.toClubId } : {}), "membership.transferredAt": now, updatedAt: now },
        $push: { "membership.clubHistory": { clubId: t.fromClubId, clubName: t.fromClubName, until: now, transferId: t.transferId } },
      } as never);
    }
  }
  const after = { ...t, ...applied.patch } as Transfer;
  if (applied.effect === "grant") await grantSecondClub(db, after);
  if (applied.effect === "fee") {
    const paymentId = await createReleaseFeePayment(db, after, Number(applied.patch.releaseFeeCents ?? 0));
    await db.collection(TRANSFERS).updateOne({ transferId: id }, { $set: { feePaymentId: paymentId } });
  }
  if (t.kind === "second_club" && applied.patch.status === "withdrawn" && t.feePaymentId) await db.collection("payments").updateOne({ paymentId: t.feePaymentId, status: "pending" }, { $set: { status: "cancelled", updatedAt: new Date() } });
  const msg = message(applied.notify, after, applied.step.note);
  await notifyMember(db, t.memberId, { key: `${id}:${applied.notify}`, type: "transfer", link: "/admin/transfers", clubId: t.fromClubId, ...msg });
  return NextResponse.json({ ok: true, status: applied.patch.status ?? t.status });
}
export const PATCH = auditedRoute(PATCH_handler);
