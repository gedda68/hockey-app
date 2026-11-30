// lib/protection/orders.ts
// Court orders and other restrictions that keep two named people apart. An order protects one member from another:
// they can't be placed in the same team, squad or fixture. Recorded and lifted only by privacy reviewers, never by the
// people placing players, and the placer is never told which order or person is involved. Pure: no database.

export interface Order {
  orderId: string; protectedMemberId: string; restrainedMemberId: string; reference: string;
  status: "active" | "lifted"; from?: string; to?: string; note?: string;
  recordedBy: string; recordedAt: string; lifted?: { by: string; at: string; note: string };
}

export const MIN_NOTE = 10;

export function validateRecord(i: { protectedMemberId?: string; restrainedMemberId?: string; reference?: string; from?: string; to?: string }): string | null {
  if (!i.protectedMemberId) return "Choose the member who is protected";
  if (!i.restrainedMemberId) return "Choose the person the order names";
  if (i.protectedMemberId === i.restrainedMemberId) return "A person can't be kept apart from themselves";
  if ((i.reference ?? "").trim().length < 3) return "Record the order's reference (court, number or date)";
  if (i.from && !Number.isFinite(Date.parse(i.from))) return "The start date isn't a date";
  if (i.to && (!Number.isFinite(Date.parse(i.to)) || (i.from && Date.parse(i.to) < Date.parse(i.from)))) return "The end date must be after the start date";
  return null;
}

/** In force on this day: active, started, and not ended (no end = until lifted). */
export function inForce(o: Pick<Order, "status" | "from" | "to">, at: Date): boolean {
  if (o.status !== "active") return false;
  const day = at.toISOString().slice(0, 10);
  if (o.from && o.from.slice(0, 10) > day) return false;
  return !o.to || o.to.slice(0, 10) >= day;
}

/** Orders in force that name two people who are both in this group. */
export function conflictsIn(orders: Order[], memberIds: string[], at: Date): Order[] {
  const set = new Set(memberIds.filter(Boolean));
  return orders.filter((o) => inForce(o, at) && set.has(o.protectedMemberId) && set.has(o.restrainedMemberId));
}

/** Lifting needs a written reason, and a reviewer other than the one who recorded it. */
export function canLift(o: Order, actorId: string, note?: string): string | null {
  if (o.status !== "active") return "This order is already lifted";
  if (o.recordedBy === actorId) return "A different reviewer must lift an order from the one who recorded it";
  if ((note ?? "").trim().length < MIN_NOTE) return "Record why it is being lifted";
  return null;
}

export const PLACEMENT_REFUSAL = "This placement can't be made. Please contact your association's privacy reviewer.";
