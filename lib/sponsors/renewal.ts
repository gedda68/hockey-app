// lib/sponsors/renewal.ts — renewal reminders for booked sponsors: when one is due, and the emails.
// Pure, except adminEmailsForScope which reads the users.

import type { Db } from "mongodb";
import { getEffectivePermissions, type Permission, type RoleAssignment } from "@/lib/types/roles";
import { proofSummary } from "@/lib/sponsors/proofHtml";
import type { Booking, DeliveryDetail } from "@/lib/sponsors/bookings";

/** Reminders go out this many days before a booking ends: a month ahead, then a week ahead. */
export const REMINDER_WINDOWS = [30, 7] as const;
export type ReminderWindow = (typeof REMINDER_WINDOWS)[number];

/**
 * Which reminder a booking is due for today: 7 once it is within a week of ending, otherwise 30 once it is within a month.
 * Working from "within" (not "exactly") means a day the job missed is made up the next day. Ended and cancelled bookings get none.
 */
export function dueWindow(b: Pick<Booking, "endDate" | "cancelled">, today: string): ReminderWindow | null {
  if (b.cancelled || today > b.endDate) return null;
  const left = Math.round((Date.parse(`${b.endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400_000);
  return left <= 7 ? 7 : left <= 30 ? 30 : null;
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dateText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const when = (w: ReminderWindow, daysLeft: number | null) => (w === 7 ? (daysLeft === 0 ? "today" : `in ${daysLeft ?? 7} day${daysLeft === 1 ? "" : "s"}`) : "within a month");

type Mail = { subject: string; html: string; text: string };

/** To the club or association's administrators: a booking is ending, here is how it went, renew or let it lapse. */
export function adminRenewalEmail(o: { orgName: string; booking: Booking; delivery: DeliveryDetail; window: ReminderWindow; appUrl: string }): Mail {
  const { booking: b, delivery: d } = o;
  const link = `${o.appUrl.replace(/\/$/, "")}/admin/sponsor-bookings`;
  const summary = proofSummary(b, d);
  const subject = `Sponsor booking ending ${when(o.window, d.daysLeft)}: ${b.partnerName}`;
  const text = `${b.partnerName}'s booking with ${o.orgName} ends on ${dateText(b.endDate)}.\n\n${summary}\n\nTo renew, add a new booking or edit this one. You can also send them a proof of delivery from the same page:\n${link}\n`;
  const html = `<div style="font-family:Arial,sans-serif;color:#334155;max-width:560px"><h2 style="color:#06054e;margin:0 0 8px">${esc(b.partnerName)}'s booking is ending</h2><p>It ends on <b>${esc(dateText(b.endDate))}</b>.</p><p>${esc(summary)}</p><p>To renew, add a new booking or edit this one. You can also send them a proof of delivery from the same page.</p><p><a href="${esc(link)}" style="background:#06054e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Open sponsor bookings</a></p><p style="font-size:12px;color:#94a3b8">${esc(o.orgName)}</p></div>`;
  return { subject, html, text };
}

/** To the sponsor's own contact: thank them, say how it went, invite them to renew. No links into the admin site. */
export function sponsorRenewalEmail(o: { orgName: string; booking: Booking; delivery: DeliveryDetail; window: ReminderWindow }): Mail {
  const { booking: b, delivery: d } = o;
  const summary = proofSummary(b, d);
  const subject = `Your sponsorship of ${o.orgName} ends ${when(o.window, d.daysLeft)}`;
  const text = `Thank you for backing ${o.orgName}.\n\nYour booking ends on ${dateText(b.endDate)}.\n\n${summary}\n\nIf you'd like to continue, just reply to this email and we'll arrange the next period.\n`;
  const html = `<div style="font-family:Arial,sans-serif;color:#334155;max-width:560px"><h2 style="color:#06054e;margin:0 0 8px">Thank you for backing ${esc(o.orgName)}</h2><p>Your booking ends on <b>${esc(dateText(b.endDate))}</b>.</p><p>${esc(summary)}</p><p>If you'd like to continue, just reply to this email and we'll arrange the next period.</p></div>`;
  return { subject, html, text };
}

const PERMS: Record<"club" | "association", Permission[]> = { club: ["club.edit", "club.members"], association: ["association.settings", "association.edit"] };

/** People who can manage sponsors for this club or association: the same permissions the bookings screen asks for, held at that scope. */
export async function adminEmailsForScope(db: Db, scopeType: "club" | "association", refs: string[]): Promise<string[]> {
  const ids = [...new Set(refs.map((r) => String(r ?? "").trim()).filter(Boolean))];
  if (!ids.length) return [];
  const legacyField = scopeType === "club" ? "clubId" : "associationId";
  const users = await db.collection("users").find({ active: { $ne: false }, $or: [{ [legacyField]: { $in: ids } }, { "roles.scopeId": { $in: ids } }] }, { projection: { email: 1, role: 1, roles: 1 } }).limit(200).toArray();
  const out = new Set<string>();
  for (const u of users) {
    const email = String(u.email ?? "").trim();
    if (!email) continue;
    const assignments = (Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role, scopeType, scopeId: ids[0], active: true }]) as RoleAssignment[];
    const ok = assignments.some((a) => a && a.active !== false && a.scopeType === scopeType && ids.includes(String(a.scopeId)) && PERMS[scopeType].some((p) => getEffectivePermissions([a]).has(p)));
    if (ok) out.add(email);
  }
  return [...out];
}
