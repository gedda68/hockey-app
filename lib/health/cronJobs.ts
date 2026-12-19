// lib/health/cronJobs.ts — the scheduled jobs, how often each should run, and a pure check of when each last ran.
// Keep in step with vercel.json (a test makes sure every scheduled job is listed here).
import type { HealthCheck } from "@/lib/health/checks";

export const CRON_JOBS: Record<string, { label: string; everyHours: number }> = {
  "admin-handover-reminders": { label: "Administrator handover reminders", everyHours: 24 },
  "events-complete": { label: "Mark finished events complete", everyHours: 24 },
  "archive-reports": { label: "Archive monthly reports (days 1 to 5)", everyHours: 24 * 31 },
  "exemption-retention": { label: "Exemption retention clean-up", everyHours: 24 },
  "operational-retention": { label: "Operational records retention", everyHours: 24 },
  "chat-retention": { label: "Chat retention clean-up", everyHours: 24 },
  "notifications": { label: "Notifications", everyHours: 24 },
  "weekly-digest": { label: "Weekly digest", everyHours: 24 },
  "admin-weekly-digest": { label: "Administrator weekly digest", everyHours: 24 * 7 },
  "sponsor-renewal-reminders": { label: "Sponsor renewal reminders", everyHours: 24 },
  "scheduled-report-emails": { label: "Scheduled report emails", everyHours: 24 },
  "membership-renewal-reminder": { label: "Membership renewal reminders", everyHours: 24 },
  "seasonal-registration-reminder": { label: "Season registration reminders", everyHours: 24 },
  "fine-reminders": { label: "Fine reminders", everyHours: 24 },
  "affiliation-reminders": { label: "Affiliation reminders", everyHours: 24 },
  "entry-reminders": { label: "Team entry closing reminders", everyHours: 24 },
  "weekly-fan-tips": { label: "Weekly fan tips email", everyHours: 24 * 7 },
};

export interface CronRunRow { job: string; lastRunAt?: string; lastOk?: boolean; lastStatus?: number; lastError?: string; lastDurationMs?: number }

const ago = (ms: number) => { const h = Math.floor(ms / 3_600_000); return h < 1 ? "less than an hour ago" : h < 48 ? `${h} hour${h === 1 ? "" : "s"} ago` : `${Math.floor(h / 24)} days ago`; };

/** One check per scheduled job: ran recently and finished, failed last time, overdue, or never recorded. */
export function cronChecks(rows: CronRunRow[], now: Date, cronSecretSet: boolean): HealthCheck[] {
  const by = new Map(rows.map((r) => [r.job, r]));
  return Object.entries(CRON_JOBS).map(([job, def]) => {
    const base = { id: `job-${job}`, group: "Daily jobs", label: def.label };
    const r = by.get(job);
    if (!r?.lastRunAt) return { ...base, status: "warn" as const, detail: cronSecretSet ? "No run recorded yet. It runs on its schedule." : "No run recorded, and the job secret is not set, so it cannot run.", fix: cronSecretSet ? undefined : "Set CRON_SECRET." };
    const age = now.getTime() - Date.parse(r.lastRunAt);
    if (r.lastOk === false) return { ...base, status: "fail" as const, detail: `Failed ${ago(age)}${r.lastError ? `: ${r.lastError}` : ""}.`, fix: "Check the host's logs for this job." };
    if (age > def.everyHours * 3_600_000 * 1.5) return { ...base, status: "warn" as const, detail: `Last ran ${ago(age)}, which is later than expected.`, fix: "Check the host's scheduled jobs are enabled." };
    return { ...base, status: "ok" as const, detail: `Last ran ${ago(age)}${r.lastDurationMs != null ? ` (${Math.round(r.lastDurationMs / 100) / 10} s)` : ""}.` };
  });
}
