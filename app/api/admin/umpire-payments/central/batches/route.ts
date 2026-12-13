// GET  /api/admin/umpire-payments/central/batches[?batchId=…&format=csv]   payout batches, or one batch's payment file
// POST /api/admin/umpire-payments/central/batches  { associationIds?: string[] }
//   Gathers every approved, priced, not-yet-batched central line into one payout batch (one payment per person).

import { auditedExport } from "@/lib/audit/auditedExport";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import clientPromise from "@/lib/mongodb";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireCentralPayer, namesForPeople } from "@/lib/officiating/centralAccess";
import { centsToDecimal, grandTotals, isPayableCentrally, statementsByPayee, type CentralLine } from "@/lib/officiating/centralPayments";
import { payoutsForPeople } from "@/lib/officiating/centralAccess";
import { toCsvRow } from "@/lib/utils/csvEscape";

const LINES = "umpire_match_payment_lines";
const BATCHES = "umpire_payout_batches";

async function GET_handler(request: NextRequest) {
  const areaDenied = await areaGuard("fees", "GET");
  if (areaDenied) return areaDenied;
  const gate = await requireCentralPayer(request);
  if (gate.response) return gate.response;

  const db = (await clientPromise).db();
  const sp = new URL(request.url).searchParams;
  const batchId = sp.get("batchId")?.trim();

  if (batchId && sp.get("format") === "csv") {
    const batch = await db.collection(BATCHES).findOne({ batchId });
    if (!batch) return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    const names = await namesForPeople(db, (batch.statements as { payeePersonId: string }[]).map((s) => s.payeePersonId));
    const payouts = await payoutsForPeople(db, (batch.statements as { payeePersonId: string }[]).map((s) => s.payeePersonId));
    let csv = "﻿" + toCsvRow(["payeePersonId", "name", "currency", "amount", "reference", "payoutMethod", "accountName", "bsb", "accountNumber", "paypalEmail", "payid"]);
    for (const s of batch.statements as { payeePersonId: string; totals: Record<string, number> }[]) {
      for (const [cur, cents] of Object.entries(s.totals)) {
        csv += toCsvRow([s.payeePersonId, names.get(s.payeePersonId) ?? "", cur, centsToDecimal(cents), `Umpire fees ${batchId}`, ...((d) => [d?.method ?? "NOT SET UP", d?.accountName ?? "", d?.bsb ?? "", d?.accountNumber ?? "", d?.paypalEmail ?? "", d?.payid ?? ""])(payouts.get(s.payeePersonId))]);
      }
    }
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="umpire-payout-${batchId}.csv"` } });
  }

  const batches = await db.collection(BATCHES).find(batchId ? { batchId } : {}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(50).toArray();
  return NextResponse.json({ batches });
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("fees", "POST");
  if (areaDenied) return areaDenied;
  const gate = await requireCentralPayer(request);
  if (gate.response) return gate.response;

  const body = (await request.json().catch(() => ({}))) as { associationIds?: unknown };
  const only = Array.isArray(body.associationIds) ? body.associationIds.map(String).filter(Boolean) : [];

  const db = (await clientPromise).db();
  const q: Record<string, unknown> = { payoutMethod: "central", status: "approved", batchId: null, amountCents: { $gt: 0 } };
  if (only.length) q.associationId = { $in: only };
  const lines = ((await db.collection(LINES).find(q).limit(5000).toArray()) as unknown as CentralLine[]).filter(isPayableCentrally);
  if (!lines.length) return NextResponse.json({ error: "No approved central lines are waiting to be paid" }, { status: 409 });

  const statements = statementsByPayee(lines);
  const batchId = `PAY-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomUUID().slice(0, 6).toUpperCase()}`;
  const now = new Date().toISOString();
  const lineIds = lines.map((l) => l.paymentLineId);
  await db.collection(LINES).updateMany({ paymentLineId: { $in: lineIds }, batchId: null }, { $set: { batchId } });
  const batch = { batchId, status: "open", createdAt: now, createdBy: gate.user.userId, lineIds, statements, totals: grandTotals(statements), payees: statements.length };
  await db.collection(BATCHES).insertOne({ ...batch });
  return NextResponse.json({ batch }, { status: 201 });
}
export const POST = auditedRoute(POST_handler);

export const GET = auditedExport(GET_handler, { report: "umpire-payout-batch", label: "Central umpire payout batch", level: "personal" });
