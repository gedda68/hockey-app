// lib/insights/schedule.ts — reports emailed on a schedule: when one is due, and the email. Pure.
// A schedule rebuilds a report each week (Monday) or month (the 1st), Brisbane time, saves it, and emails a private,
// expiring, view-only link (the same links as report sharing), so figures never travel as attachments.

import { z } from "zod";
import { isShareableKind } from "@/lib/insights/shareKinds";

export const FREQUENCIES = ["weekly", "monthly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const MAX_RECIPIENTS = 10;

export const ScheduleInput = z.object({
  kind: z.string().refine(isShareableKind, "This report can list people, so it can't be emailed on a schedule"),
  frequency: z.enum(FREQUENCIES),
  recipients: z.array(z.string().trim().toLowerCase().email().max(200)).min(1, "Add at least one email address").max(MAX_RECIPIENTS),
  linkDays: z.number().int().min(1).max(90).default(14),
});
export type ScheduleInputT = z.infer<typeof ScheduleInput>;

/** "a@x.com, b@y.com" or one per line, to a clean list (the form is lenient; the API is strict). */
export const splitEmails = (text: string): string[] => [...new Set(text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];

const BRISBANE_MS = 10 * 3600_000; // Brisbane has no daylight saving

/** Brisbane's calendar date for an instant, as YYYY-MM-DD. */
export const brisbaneDay = (now: Date) => new Date(now.getTime() + BRISBANE_MS).toISOString().slice(0, 10);

/** The current period's key and start (a Monday, or the 1st), in Brisbane. */
export function periodOf(frequency: Frequency, now: Date): { key: string; start: string } {
  const day = brisbaneDay(now);
  if (frequency === "monthly") return { key: `m:${day.slice(0, 7)}`, start: `${day.slice(0, 7)}-01` };
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const start = d.toISOString().slice(0, 10);
  return { key: `w:${start}`, start };
}

/**
 * Due when this period hasn't been sent and the schedule existed before the period began, so a new schedule starts with the next
 * Monday or the next 1st rather than sending at once. Working from "this period not yet sent" means a day the job missed is made up.
 */
export function isDue(s: { frequency: Frequency; lastRunKey?: string; createdAt: string; active?: boolean }, now: Date): { due: boolean; key: string } {
  const p = periodOf(s.frequency, now);
  const due = s.active !== false && s.lastRunKey !== p.key && brisbaneDay(new Date(s.createdAt)) < p.start;
  return { due, key: p.key };
}

const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Brisbane" });

export function reportEmail(o: { title: string; organisation: string; link: string; expiresAt: string; frequency: Frequency }): { subject: string; html: string; text: string } {
  const how = o.frequency === "weekly" ? "weekly" : "monthly";
  const subject = `${o.title} (${o.organisation})`;
  const text = `Your ${how} report from ${o.organisation}: ${o.title}.\n\nOpen it here (view only, no sign-in needed): ${o.link}\n\nThe link works until ${dateText(o.expiresAt)}. Please don't forward it outside the people who should see it.\n`;
  const html = `<div style="font-family:Arial,sans-serif;color:#334155;max-width:560px"><h2 style="color:#06054e;margin:0 0 8px">${esc(o.title)}</h2><p>Your ${how} report from <b>${esc(o.organisation)}</b> is ready.</p><p><a href="${esc(o.link)}" style="background:#06054e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Open the report</a></p><p style="font-size:12px;color:#64748b">View only, no sign-in needed. The link works until ${esc(dateText(o.expiresAt))}. Please don't forward it outside the people who should see it.</p></div>`;
  return { subject, html, text };
}
