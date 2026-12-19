import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { writableDb } from "../helpers/writableDb";

vi.mock("@/lib/mongodb", () => ({ getDatabase: vi.fn() }));

import { CRON_JOBS, cronChecks } from "@/lib/health/cronJobs";
import { recordCronRun } from "@/lib/health/cronLog";

const NOW = new Date("2027-03-01T10:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const one = (row: Record<string, unknown> | null) => cronChecks(row ? [{ job: "fine-reminders", ...row }] : [], NOW, true).find((c) => c.id === "job-fine-reminders")!;

describe("job run log", () => {
  it("lists every scheduled job, and every job route is logged", () => {
    const sched = (JSON.parse(readFileSync("vercel.json", "utf8")).crons as { path: string }[]).map((c) => c.path.split("?")[0].replace("/api/cron/", ""));
    for (const j of new Set(sched)) expect(CRON_JOBS[j], `${j} is missing from CRON_JOBS`).toBeTruthy();
    for (const d of readdirSync("app/api/cron")) expect(readFileSync(`app/api/cron/${d}/route.ts`, "utf8"), d).toContain(`loggedCron("${d}"`);
  });
  it("ok when it ran recently, failed when the last run failed, warn when overdue or never run", () => {
    expect(one({ lastRunAt: hoursAgo(5), lastOk: true }).status).toBe("ok");
    expect(one({ lastRunAt: hoursAgo(5), lastOk: false, lastError: "boom" }).status).toBe("fail");
    expect(one({ lastRunAt: hoursAgo(60), lastOk: true }).status).toBe("warn");
    expect(one(null).status).toBe("warn");
    expect(cronChecks([], NOW, false)[0].detail).toMatch(/job secret/);
  });
  it("records a run, and skips ones that were turned away", async () => {
    const db = writableDb({});
    await recordCronRun(db as never, "fine-reminders", { status: 200, ms: 1200 }, NOW);
    await recordCronRun(db as never, "chat-retention", { status: 401, ms: 3 }, NOW);
    await recordCronRun(db as never, "events-complete", { status: 500, ms: 9, error: "x" }, NOW);
    const rows = (db as never as { _data?: unknown }) && await (db as never as { collection: (n: string) => { find: (q: object) => { toArray: () => Promise<Record<string, unknown>[]> } } }).collection("cron_runs").find({}).toArray();
    const jobs = rows.map((r) => r.job);
    expect(jobs).toContain("fine-reminders");
    expect(jobs).toContain("events-complete");
    expect(jobs).not.toContain("chat-retention");
    expect(rows.find((r) => r.job === "events-complete")?.lastOk).toBe(false);
  });
});
