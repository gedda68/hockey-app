// PATCH /api/admin/umpire-payments/central/batches/[batchId]  { action: "mark-paid" | "cancel" }
// mark-paid: every line in the batch becomes paid and is mirrored into its association's expense ledger.
// cancel:    an open batch is released; its lines go back to waiting.

import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireCentralPayer } from "@/lib/officiating/centralAccess";
import { recordExpenseLedgerForPaidUmpireLine } from "@/lib/finance/expenseLedgerFromUmpireLine";

const LINES = "umpire_match_payment_lines";
const BATCHES = "umpire_payout_batches";

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ batchId: string }> }) {
  const areaDenied = await areaGuard("fees", "PATCH");
  if (areaDenied) return areaDenied;
  const gate = await requireCentralPayer(request);
  if (gate.response) return gate.response;

  const { batchId } = await params;
  const { action } = (await request.json().catch(() => ({}))) as { action?: string };
  const db = (await clientPromise).db();
  const batch = await db.collection(BATCHES).findOne({ batchId });
  if (!batch) return NextResponse.json({ error: "Batch not found" }, { status: 404 });
  if (batch.status !== "open") return NextResponse.json({ error: `This batch is already ${batch.status}` }, { status: 409 });
  const now = new Date().toISOString();

  if (action === "cancel") {
    await db.collection(LINES).updateMany({ batchId }, { $set: { batchId: null } });
    await db.collection(BATCHES).updateOne({ batchId }, { $set: { status: "cancelled", cancelledAt: now, cancelledBy: gate.user.userId } });
    return NextResponse.json({ ok: true, status: "cancelled" });
  }
  if (action !== "mark-paid") return NextResponse.json({ error: "action must be mark-paid or cancel" }, { status: 400 });

  const lines = await db.collection(LINES).find({ batchId, status: "approved" }).toArray();
  await db.collection(LINES).updateMany({ batchId, status: "approved" }, { $set: { status: "paid", paidAt: now, paidBy: gate.user.userId } });
  for (const l of lines) {
    try {
      await recordExpenseLedgerForPaidUmpireLine({
        db, associationId: String(l.associationId), paymentLineId: String(l.paymentLineId), amountCents: l.amountCents as number | null,
        fixtureId: String(l.fixtureId ?? ""), seasonCompetitionId: String(l.seasonCompetitionId ?? ""), umpireId: String(l.umpireId ?? ""),
        paidAtIso: now, createdBy: gate.user.userId,
      });
    } catch (e) { console.error("[central payout] ledger mirror failed:", e); }
  }
  await db.collection(BATCHES).updateOne({ batchId }, { $set: { status: "paid", paidAt: now, paidBy: gate.user.userId } });
  return NextResponse.json({ ok: true, status: "paid", lines: lines.length });
}
export const PATCH = auditedRoute(PATCH_handler);
