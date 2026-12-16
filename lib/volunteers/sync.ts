// lib/volunteers/sync.ts
// Keeping automatically planned volunteer shifts in step with the fixtures they came from. Pure.
// A shift made from fixtures carries an autoKey. Planning the same fixtures again gives the shifts that should exist now:
// one with the same key but different times has moved, one whose key is gone has no match behind it any more.
import type { PlannedShift } from "@/lib/volunteers/plan";

export interface ExistingShift { shiftId: string; autoKey: string; kind: string; label: string; date: string; startTime: string; endTime: string; location?: string }
export interface When { date: string; startTime: string; endTime: string; location?: string }
export interface ShiftChange { shift: ExistingShift; from: When; to: When }

const whenOf = (s: When): When => ({ date: s.date, startTime: s.startTime, endTime: s.endTime, ...(s.location ? { location: s.location } : {}) });
const same = (a: When, b: When) => a.date === b.date && a.startTime === b.startTime && a.endTime === b.endTime && (a.location ?? "") === (b.location ?? "");

/** Which open, future, automatic shifts have moved or lost their match, and which planned shifts don't exist yet. */
export function diffShifts(existing: ExistingShift[], plan: PlannedShift[], allKeys: Set<string>, today: string): { moved: ShiftChange[]; cancelled: ExistingShift[]; missing: PlannedShift[] } {
  const planned = new Map(plan.map((p) => [p.autoKey, p]));
  const moved: ShiftChange[] = [], cancelled: ExistingShift[] = [];
  for (const s of existing) {
    if (!s.autoKey || s.date < today) continue;
    const p = planned.get(s.autoKey);
    if (!p) { cancelled.push(s); continue; }
    if (!same(whenOf(s), whenOf(p))) moved.push({ shift: s, from: whenOf(s), to: whenOf(p) });
  }
  const missing = plan.filter((p) => !allKeys.has(p.autoKey) && p.date >= today);
  return { moved, cancelled, missing };
}
