// PATCH /api/admin/nominations/[id]/fee
//   { action: "mark_paid", method?, reference? }   record a payment taken outside the app (cash, bank transfer)
//   { action: "waive", reason }                    waive the fee (administrator, not the nominee, written reason)
//   { action: "mark_refunded", note? }             after a flagged refund has been paid back
// The payment record behind the fee is updated too, so it shows correctly wherever payments are listed.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { waiveProblem, type NominationFee } from "@/lib/nominations/fee";
import { currentFee } from "@/lib/nominations/feeStore";
import type { NominationWindow } from "@/types/nominations";

type Params = { params: Promise<{ id: string }> };
/** People who handle money for a club or association. */
const FEE_ROLES = ["super-admin", "association-admin", "club-admin", "registrar", "assoc-registrar"];
const METHODS = ["cash", "bank_transfer", "card_in_person", "other"];

const filterFor = (id: string) => (ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { nominationId: id });

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("teams", "PATCH");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!FEE_ROLES.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: string; method?: string; reference?: string; reason?: string; note?: string };
  const db = (await clientPromise).db(dbName());
  const nom = (await db.collection("rep_nominations").findOne(filterFor(id))) as (Record<string, any> & { fee?: NominationFee }) | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!nom) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });
  if (!nom.fee) return NextResponse.json({ error: "This nomination has no fee" }, { status: 409 });

  // The window's organisation owns the fee; only people in it may handle it.
  const win = nom.windowId ? ((await db.collection("nomination_windows").findOne({ windowId: nom.windowId })) as NominationWindow | null) : null;
  if (session.role !== "super-admin") {
    const scopeType = win?.scopeType ?? "club";
    const scopeId = win?.scopeId ?? String(nom.clubId ?? "");
    const denied = await assertScopeMatch(session, scopeType, scopeId);
    if (denied) return denied;
  }
  const isNominee = [nom.nomineeId, nom.memberId].some((v) => v && (v === session.memberId || v === session.userId));
  if (isNominee) return NextResponse.json({ error: "You can't handle your own nomination fee. Ask another administrator." }, { status: 403 });

  const fee = (await currentFee(db, nom.fee)) as NominationFee;
  const at = new Date();
  const iso = at.toISOString();
  let next: NominationFee;

  if (body.action === "mark_paid") {
    if (fee.status !== "pending") return NextResponse.json({ error: `The fee is already ${fee.status.replace("_", " ")}` }, { status: 409 });
    const method = METHODS.includes(String(body.method)) ? String(body.method) : "other";
    await db.collection("payments").updateOne({ paymentId: fee.paymentId }, { $set: { status: "paid", paidDate: at, paymentMethod: method, ...(body.reference ? { transactionId: String(body.reference).slice(0, 80) } : {}), updatedAt: at } });
    next = { ...fee, status: "paid", paidAt: iso };
  } else if (body.action === "waive") {
    if (fee.status !== "pending") return NextResponse.json({ error: `Only an unpaid fee can be waived (this one is ${fee.status.replace("_", " ")})` }, { status: 409 });
    const problem = waiveProblem({ role: session.role, isNominee, reason: body.reason });
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    await db.collection("payments").updateOne({ paymentId: fee.paymentId }, { $set: { status: "cancelled", notes: `Waived: ${String(body.reason).trim().slice(0, 200)}`, updatedAt: at } });
    next = { ...fee, status: "waived", waived: { by: session.userId, byName: session.name, reason: String(body.reason).trim().slice(0, 300), at: iso } };
  } else if (body.action === "mark_refunded") {
    if (fee.status !== "refund_due") return NextResponse.json({ error: "No refund is due on this fee" }, { status: 409 });
    await db.collection("payments").updateOne({ paymentId: fee.paymentId }, { $set: { status: "refunded", ...(body.note ? { notes: String(body.note).slice(0, 200) } : {}), updatedAt: at } });
    next = { ...fee, status: "refunded", refundedAt: iso };
  } else {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  await db.collection("rep_nominations").updateOne(filterFor(id), { $set: { fee: next, updatedAt: iso } });
  return NextResponse.json({ ok: true, fee: next });
}

export const PATCH = auditedRoute(PATCH_handler);
