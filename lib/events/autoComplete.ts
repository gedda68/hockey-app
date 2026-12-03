// Events that have been and gone are marked Completed on their own: a scheduled event whose last day
// (end date, or start date when there is none) is before today in Brisbane (UTC+10).
import type { Db } from "mongodb";

const DAY = 24 * 3600e3;
const BRISBANE = 10 * 3600e3;

/** 00:00 today in Brisbane, as an instant. */
export function startOfBrisbaneDay(now: Date): Date {
  return new Date(Math.floor((now.getTime() + BRISBANE) / DAY) * DAY - BRISBANE);
}

/** Marks past scheduled events Completed. Never throws: listing events must not fail because of housekeeping. */
export async function completePastEvents(db: Db, now: Date = new Date()): Promise<number> {
  try {
    const today = startOfBrisbaneDay(now);
    const res = await db.collection("events").updateMany(
      { deleted: { $ne: true }, status: "scheduled", $expr: { $lt: [{ $ifNull: ["$endDate", "$startDate"] }, today] } },
      { $set: { status: "completed", completedAt: now, autoCompleted: true, updatedAt: now } },
    );
    return res.modifiedCount;
  } catch (e) {
    console.error("completePastEvents failed", e);
    return 0;
  }
}
