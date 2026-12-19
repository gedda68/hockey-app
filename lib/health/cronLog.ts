// lib/health/cronLog.ts — remembers when each scheduled job last ran and whether it finished, so System health can say so.
// Recording never changes what a job does: a failure to record is ignored.
import type { Db } from "mongodb";
import type { NextRequest } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export const CRON_RUNS = "cron_runs";

/** A job that was turned away (wrong secret, no secret set) did not run, so it is not recorded. */
export const REFUSED = new Set([401, 403, 503]);

export async function recordCronRun(db: Db, job: string, o: { status: number; ms: number; error?: string }, now = new Date()): Promise<void> {
  if (REFUSED.has(o.status)) return;
  const ok = o.status < 400;
  await db.collection(CRON_RUNS).updateOne(
    { job },
    { $set: { job, lastRunAt: now.toISOString(), lastOk: ok, lastStatus: o.status, lastDurationMs: o.ms, lastError: ok ? null : (o.error ?? `Status ${o.status}`).slice(0, 200) }, $inc: { runs: 1 } },
    { upsert: true },
  );
}

/** Wraps a job's handler: runs it as before, then notes the outcome. */
export function loggedCron<R extends Response>(job: string, handler: (request: NextRequest) => Promise<R>) {
  return async (request: NextRequest): Promise<R> => {
    const started = Date.now();
    try {
      const res = await handler(request);
      await getDatabase().then((db) => recordCronRun(db, job, { status: res.status, ms: Date.now() - started })).catch(() => undefined);
      return res;
    } catch (e) {
      await getDatabase().then((db) => recordCronRun(db, job, { status: 500, ms: Date.now() - started, error: e instanceof Error ? e.message : "Failed" })).catch(() => undefined);
      throw e;
    }
  };
}
