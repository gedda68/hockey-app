// lib/finance/clubNotices.ts — a notice for a club's finance people (in-app and by email), like the one fines send to
// associations. Best effort: a failed notice never undoes the invoice it is about.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { sendEmail } from "@/lib/email/client";
import { getEffectivePermissions, type RoleAssignment } from "@/lib/types/roles";
import type { Notice } from "@/lib/finance/fines";

type Doc = Record<string, unknown>;
export const CLUB_NOTICES_COL = "club_notices";

/** People holding club finance access in this club: their member ids and emails (the club's own contact email too). */
export async function clubFinanceContacts(db: Db, clubId: string): Promise<{ memberIds: string[]; emails: string[] }> {
  const users = (await db.collection("users").find({ active: { $ne: false }, $or: [{ clubId }, { "roles.scopeId": clubId }] }, { projection: { email: 1, memberId: 1, role: 1, roles: 1, clubId: 1 } }).limit(200).toArray()) as Doc[];
  const memberIds = new Set<string>(), emails = new Set<string>();
  for (const u of users) {
    const assignments = (Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role, scopeType: "club", scopeId: u.clubId, active: true }]) as RoleAssignment[];
    const mine = assignments.filter((a) => a && a.active !== false && a.scopeType === "club" && a.scopeId === clubId);
    if (!mine.some((a) => (getEffectivePermissions([a]) as Set<string>).has("club.fees"))) continue;
    if (u.memberId) memberIds.add(String(u.memberId));
    if (u.email) emails.add(String(u.email));
  }
  const club = (await db.collection("clubs").findOne({ id: clubId }, { projection: { contact: 1, email: 1 } })) as Doc | null;
  const own = (club?.contact as Doc | undefined)?.email ?? club?.email;
  if (typeof own === "string" && own.includes("@")) emails.add(own);
  return { memberIds: [...memberIds], emails: [...emails] };
}

export async function notifyClub(db: Db, clubId: string, n: Notice): Promise<void> {
  try {
    const now = (n.now ?? new Date()).toISOString();
    await db.collection(CLUB_NOTICES_COL).updateOne({ clubId, refId: n.refId }, { $setOnInsert: { noticeId: `ntc-${randomUUID()}`, clubId, kind: n.kind, title: n.title, message: n.message, link: n.link, refId: n.refId, createdAt: now } }, { upsert: true });
    const c = await clubFinanceContacts(db, clubId);
    for (const to of c.emails) await sendEmail({ to, subject: n.title, html: `<p>${n.message}</p>`, text: n.message }).catch(() => undefined);
    const { refreshForMember } = await import("@/lib/notifications/engine");
    for (const m of c.memberIds.slice(0, 20)) await refreshForMember(db, m, n.now ?? new Date(), true).catch(() => undefined);
  } catch (e) {
    console.error("notifyClub failed:", e);
  }
}
