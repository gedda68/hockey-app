// lib/officiating/acceptDeadline.ts — an allocation must be accepted by two days before the match starts.
// Someone allocated inside that window gets a day to reply (never past the start), so a late allocation isn't born lapsed.
export const ACCEPT_BEFORE_HOURS = 48;
export const LATE_ALLOCATION_GRACE_HOURS = 24;
const HOUR = 3600_000;

export function acceptDeadline(scheduledStart: string | null | undefined, dateAllocated?: string | null): Date | null {
  const start = scheduledStart ? Date.parse(scheduledStart) : NaN;
  if (!Number.isFinite(start)) return null;
  let deadline = start - ACCEPT_BEFORE_HOURS * HOUR;
  const alloc = dateAllocated ? Date.parse(dateAllocated) : NaN;
  if (Number.isFinite(alloc)) deadline = Math.max(deadline, alloc + LATE_ALLOCATION_GRACE_HOURS * HOUR);
  return new Date(Math.min(deadline, start));
}

/** An allocation nobody has answered by the deadline. Accepted and declined ones are settled either way. */
export function hasLapsed(slot: { allocationStatus?: string; dateAllocated?: string | null; isStandby?: boolean }, scheduledStart: string | null | undefined, now: Date = new Date()): boolean {
  if (slot.isStandby || slot.allocationStatus === "accepted" || slot.allocationStatus === "declined") return false;
  const d = acceptDeadline(scheduledStart, slot.dateAllocated);
  return d !== null && now.getTime() > d.getTime();
}
