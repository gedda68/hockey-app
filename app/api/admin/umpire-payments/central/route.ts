// GET /api/admin/umpire-payments/central?status=approved|pending|paid&associationId=…
// What the central system owes each umpire, one statement per person across every association that pays centrally.

import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { areaGuard } from "@/lib/access/enforce";
import { requireCentralPayer, namesForPeople, payoutsForPeople } from "@/lib/officiating/centralAccess";
import { maskedPayout } from "@/lib/payments/payee";
import { grandTotals, statementsByPayee, type CentralLine } from "@/lib/officiating/centralPayments";

export async function GET(request: NextRequest) {
  const areaDenied = await areaGuard("fees", "GET");
  if (areaDenied) return areaDenied;
  const gate = await requireCentralPayer(request);
  if (gate.response) return gate.response;

  const sp = new URL(request.url).searchParams;
  const status = sp.get("status") ?? "approved";
  const associationId = sp.get("associationId")?.trim();
  const q: Record<string, unknown> = { payoutMethod: "central" };
  if (["pending", "approved", "paid"].includes(status)) q.status = status;
  if (associationId) q.associationId = associationId;
  if (status === "approved") q.batchId = null;

  const db = (await clientPromise).db();
  const lines = (await db.collection("umpire_match_payment_lines").find(q).limit(5000).toArray()) as unknown as CentralLine[];
  const statements = statementsByPayee(lines);
  const names = await namesForPeople(db, statements.map((s) => s.payeePersonId));
  const payouts = await payoutsForPeople(db, statements.map((s) => s.payeePersonId));
  return NextResponse.json({
    status,
    statements: statements.map((s) => ({ ...s, name: names.get(s.payeePersonId) ?? null, payout: maskedPayout(payouts.get(s.payeePersonId)), payoutReady: payouts.has(s.payeePersonId) })),
    totals: grandTotals(statements),
    lineCount: lines.length,
  });
}
