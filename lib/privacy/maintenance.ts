// lib/privacy/maintenance.ts
// Daily privacy housekeeping, run from the retention cron: expired notifications go, old closed request
// records go, and the privacy officer hears about requests that are overdue or nearly due.

import type { Db } from "mongodb";
import { REQUESTS } from "@/lib/privacy/store";
import { DUE_SOON_DAYS, REQUEST_RECORD_YEARS, clock, isOpen } from "@/lib/privacy/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface MaintenanceResult { notificationsPurged: number; requestRecordsPurged: number; overdue: number; dueSoon: number }

export async function runPrivacyMaintenance(db: Db, now = new Date()): Promise<{ result: MaintenanceResult; attention: Doc[] }> {
  const iso = now.toISOString();
  const notificationsPurged = (await db.collection("member_notifications").deleteMany({ expiresAt: { $lt: iso } })).deletedCount ?? 0;

  const cutoff = new Date(now.getTime() - REQUEST_RECORD_YEARS * 365 * 86_400_000).toISOString();
  const requestRecordsPurged = (await db.collection(REQUESTS).deleteMany({ status: { $in: ["completed", "refused", "withdrawn"] }, completedAt: { $lt: cutoff } })).deletedCount ?? 0;

  const open = ((await db.collection(REQUESTS).find({}).limit(2000).toArray()) as Doc[]).filter((r) => isOpen(String(r.status)));
  const attention = open.filter((r) => ["overdue", "due_soon"].includes(clock(r as never, now).state)).sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt)));
  return {
    result: { notificationsPurged, requestRecordsPurged, overdue: attention.filter((r) => clock(r as never, now).state === "overdue").length, dueSoon: attention.filter((r) => clock(r as never, now).state === "due_soon").length },
    attention,
  };
}

/** Plain text for the privacy officer: what is overdue and what is due within a week. */
export function attentionEmail(attention: Doc[], now = new Date(), baseUrl = ""): { subject: string; text: string } | null {
  if (!attention.length) return null;
  const lines = attention.slice(0, 50).map((r) => {
    const c = clock(r as never, now);
    return `- ${r.type} for ${r.subjectName ?? r.subjectMemberId}: ${c.state === "overdue" ? `${Math.abs(c.days)} day(s) overdue` : `due in ${c.days} day(s)`} (${r.requestId})`;
  });
  return {
    subject: `Privacy requests need attention (${attention.length})`,
    text: `These privacy requests are overdue or due within ${DUE_SOON_DAYS} days:\n\n${lines.join("\n")}\n\nOpen the queue: ${baseUrl}/admin/privacy-requests\n`,
  };
}
