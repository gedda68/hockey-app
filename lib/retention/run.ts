// lib/retention/run.ts
// Daily clean-up for the records the other clean-ups don't cover. Only resolved problem reports for now.
import type { Db } from "mongodb";
import { PROBLEM_REPORTS } from "@/lib/support/problemReport";
import { problemReportCutoff } from "@/lib/retention/schedule";

export interface OperationalResult { problemReports: number; dryRun: boolean }

export async function runOperationalRetention(db: Db, now = new Date(), dryRun = false): Promise<OperationalResult> {
  const filter = { status: "resolved", updatedAt: { $lt: problemReportCutoff(now) } };
  const problemReports = dryRun ? await db.collection(PROBLEM_REPORTS).countDocuments(filter) : (await db.collection(PROBLEM_REPORTS).deleteMany(filter)).deletedCount ?? 0;
  return { problemReports, dryRun };
}
