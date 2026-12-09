// GET /api/member/my-umpire-payments
// An umpire's own statement across every association, keyed on their person id.

import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { grandTotals, statementsByPayee, type CentralLine } from "@/lib/officiating/centralPayments";

export async function GET(_request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const ids = [session.memberId, session.userId].filter((v): v is string => !!v);
  if (!ids.length) return NextResponse.json({ lines: [], statements: [], totals: {} });

  const db = (await clientPromise).db();
  // Their person id as used on payment lines (member id or umpire number from the register).
  const reg = await db.collection("association_official_register").find({ memberId: { $in: ids } }, { projection: { memberId: 1, umpireNumber: 1 } }).toArray();
  const personIds = [...new Set([...ids, ...reg.flatMap((r) => [String(r.memberId ?? ""), String(r.umpireNumber ?? "")]).filter(Boolean)])];
  const lines = (await db.collection("umpire_match_payment_lines")
    .find({ $or: [{ payeePersonId: { $in: personIds } }, { umpireId: { $in: personIds } }] }, { projection: { _id: 0 } })
    .sort({ createdAt: -1 }).limit(500).toArray()) as unknown as CentralLine[];
  const statements = statementsByPayee(lines);
  return NextResponse.json({ lines, statements, totals: grandTotals(statements) });
}
