// GET/PUT /api/member/payout-details — how this person wants to be paid, shared by every association and club that pays them.

import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { maskedPayout, validPayout, type PayoutDetails } from "@/lib/payments/payee";

const personOf = (s: { memberId?: string | null; userId?: string | null }) => s.memberId || s.userId || "";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const id = personOf(session);
  const d = id ? await (await clientPromise).db().collection("payee_profiles").findOne({ personId: id }) : null;
  const p = (d?.payout as PayoutDetails | undefined) ?? null;
  return NextResponse.json({ payout: p, masked: maskedPayout(p) });
}

async function PUT_handler(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const id = personOf(session);
  if (!id) return NextResponse.json({ error: "No member record on this login." }, { status: 400 });
  const v = validPayout((await request.json().catch(() => ({}))) as Record<string, unknown>);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  await (await clientPromise).db().collection("payee_profiles").updateOne({ personId: id }, { $set: { payout: v.value, updatedAt: new Date().toISOString() }, $setOnInsert: { personId: id, createdAt: new Date().toISOString() } }, { upsert: true });
  return NextResponse.json({ payout: v.value, masked: maskedPayout(v.value) });
}
export const PUT = auditedRoute(PUT_handler);
