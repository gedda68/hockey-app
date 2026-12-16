// lib/retention/schedule.ts
// The retention schedule: one plain-language list of what is kept and for how long, read from the same constants the
// clean-ups use, so the page can't drift from what actually happens.
import { REQUEST_RECORD_YEARS, RETENTION_YEARS } from "@/lib/privacy/rules";
import { RETENTION_DAYS } from "@/lib/chat/rules";
import { RETENTION_MONTHS } from "@/lib/exemptions/rules";

export type How = "automatic" | "reviewed" | "kept";
export interface RetentionRule { id: string; what: string; keep: string; how: How; detail: string }

export const PROBLEM_REPORT_MONTHS = 12;

export const HOW_LABEL: Record<How, string> = { automatic: "Cleared automatically", reviewed: "Proposed, then a person approves", kept: "Not deleted automatically" };

export const RETENTION_RULES: RetentionRule[] = [
  { id: "members", what: "Member records after membership ends", keep: `${RETENTION_YEARS} years after the last membership period`, how: "reviewed", detail: "A list is proposed for review. Each person goes through the normal erasure request, plan and second-administrator approval. Anything with a legal or safety reason to keep is flagged and not removed." },
  { id: "privacy-requests", what: "Finished privacy request records (copies, corrections, erasure)", keep: `${REQUEST_RECORD_YEARS} years after completion`, how: "automatic", detail: "Open requests are never cleared." },
  { id: "notifications", what: "In-app notifications", keep: "Until each one's own expiry date", how: "automatic", detail: "Cleared daily once expired." },
  { id: "chat", what: "Chat messages and pictures", keep: `${RETENTION_DAYS} days`, how: "automatic", detail: "Pictures added but never sent go after a day. Reports that were dismissed or actioned go after the same period. Open reports are kept until someone has dealt with them." },
  { id: "exemptions", what: "Evidence supporting an exemption request", keep: `${RETENTION_MONTHS} months after the request is finished`, how: "automatic", detail: "Deleted by the daily exemption clean-up." },
  { id: "problem-reports", what: "Resolved problem reports", keep: `${PROBLEM_REPORT_MONTHS} months after they were resolved`, how: "automatic", detail: "Unresolved reports are kept until someone deals with them." },
  { id: "audit", what: "Audit trail of admin actions and the export log", keep: "No automatic deletion", how: "kept", detail: "These are the record of who did what, so nothing clears them." },
  { id: "competition", what: "Match results, ladders, fixtures and season records", keep: "No automatic deletion", how: "kept", detail: "These are the competition's public record." },
];

/** When a resolved report becomes old enough to clear. */
export const problemReportCutoff = (now: Date) => { const d = new Date(now); d.setMonth(d.getMonth() - PROBLEM_REPORT_MONTHS); return d.toISOString(); };
