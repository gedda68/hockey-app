// lib/protection/server.ts — checks used wherever people are placed together.
import type { Db } from "mongodb";
import { NextResponse } from "next/server";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { PLACEMENT_REFUSAL, conflictsIn, type Order } from "@/lib/protection/orders";

export const ORDERS = "protection_orders";

export async function activeOrdersAmong(db: Db, memberIds: string[]): Promise<Order[]> {
  const ids = [...new Set(memberIds.filter(Boolean).map(String))];
  if (ids.length < 2) return [];
  const rows = (await db.collection(ORDERS).find({ status: "active", protectedMemberId: { $in: ids }, restrainedMemberId: { $in: ids } }).toArray()) as unknown as Order[];
  return conflictsIn(rows, ids, new Date());
}

/**
 * A 409 when two people in this group are kept apart by an order, else null. The refusal never says who or why.
 * The attempt is logged for the reviewers.
 */
export async function blockIfKeptApart(db: Db, memberIds: string[], where: { place: string; resourceId: string; userId?: string; userEmail?: string }): Promise<NextResponse | null> {
  const hit = await activeOrdersAmong(db, memberIds);
  if (!hit.length) return null;
  try {
    await logPlatformAudit({ userId: where.userId ?? "unknown", userEmail: where.userEmail ?? "", category: "protection", action: "placement_blocked", resourceType: where.place, resourceId: where.resourceId, summary: "A placement was refused because of a protection order", after: { orderIds: hit.map((o) => o.orderId) } });
  } catch { /* the refusal stands even if logging fails */ }
  return NextResponse.json({ error: PLACEMENT_REFUSAL, code: "PLACEMENT_RESTRICTED" }, { status: 409 });
}
