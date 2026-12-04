// lib/meetings/vacancyAlert.ts — telling the committee about a vacancy.
// The Secretary records the end date and reason code and notifies the committee. This does the telling: an email now to
// every committee member who has an address, and an in-app notification (plus SMS, WhatsApp and push where they have
// those on) through the notification engine. Only the public wording is ever used; disciplinary detail never appears.

import type { Db } from "mongodb";
import { sendEmail } from "@/lib/email/client";
import { getOrgRole, type OrgType } from "@/lib/access/matrix";
import type { Candidate } from "@/lib/notifications/candidates";
import { refreshForMember } from "@/lib/notifications/engine";
import { EXECUTIVE_CATEGORIES } from "@/lib/meetings/meetings";
import { nameOf, VACANCIES, type Holding } from "@/lib/meetings/server";

export interface VacancyLike {
  vacancyId: string; orgType: OrgType; orgId: string; title: string; publicMinutes: string; vacatedOn: string; remainderEnds?: string | null;
  handoverBy: string; meetingBy?: string; status: string;
}

const DAY = 86_400_000;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const dayText = (d?: string | null) => (d ? new Date(d + (d.length === 10 ? "T00:00:00Z" : "")).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Brisbane" }) : "");

/** Special meeting to fill it: within 28 days of the vacancy. */
export const meetingByDate = (vacatedOn: string) => new Date(new Date(vacatedOn + "T00:00:00Z").getTime() + 28 * DAY).toISOString().slice(0, 10);

/** Everyone currently on the committee (an executive or committee role) of this club or association. */
export async function committeeOf(db: Db, org: { orgType: OrgType; orgId: string }, exclude: string[] = []) {
  const members = await db.collection("members").find(
    { roleHoldings: { $elemMatch: { orgId: org.orgId } } },
    { projection: { memberId: 1, personalInfo: 1, contact: 1, roleHoldings: 1 } },
  ).limit(2000).toArray();
  const now = Date.now();
  return members
    .filter((m) => !exclude.includes(String(m.memberId)))
    .filter((m) => ((m.roleHoldings as Holding[] | undefined) ?? []).some((h) => {
      if (h.orgId !== org.orgId || (h.status && h.status !== "active") || (h.expiresAt && new Date(h.expiresAt).getTime() <= now)) return false;
      const r = getOrgRole(org.orgType, org.orgId, h.roleKey);
      return !!r && EXECUTIVE_CATEGORIES.has(r.category);
    }))
    .map((m) => ({ memberId: String(m.memberId), name: nameOf(m), email: String((m.contact as Record<string, unknown> | undefined)?.primaryEmail ?? (m.contact as Record<string, unknown> | undefined)?.email ?? "").trim() }));
}

export function vacancyEmail(v: VacancyLike, origin: string, orgName: string) {
  const link = `${origin}/admin/meetings`;
  const by = v.meetingBy ?? meetingByDate(v.vacatedOn);
  const wording = v.publicMinutes.replace(`${v.title}: `, "");
  const html = `
    <p><strong>Vacancy: ${esc(v.title)}</strong></p>
    <p>${esc(orgName)} has a committee vacancy. ${esc(v.title)} was vacated on ${esc(dayText(v.vacatedOn))} (${esc(wording)}).</p>
    ${v.remainderEnds ? `<p>Whoever fills it serves the rest of the term, to ${esc(dayText(v.remainderEnds))}.</p>` : ""}
    <p>The committee calls a special meeting to fill it, ideally by <strong>${esc(dayText(by))}</strong> (28 days from the vacancy). Keys, records, account access and bank signatory changes are due back by ${esc(dayText(v.handoverBy))}.</p>
    <p><a href="${link}">Call a special meeting</a></p>
    <p style="color:#666;font-size:12px">Committee members only. Please keep the reason within the committee.</p>`;
  const text = `Vacancy: ${v.title}\n${orgName}: ${v.title} was vacated on ${dayText(v.vacatedOn)} (${wording}).\nCall a special meeting to fill it, ideally by ${dayText(by)}.\nHandover due ${dayText(v.handoverBy)}.\n${link}`;
  return { subject: `Committee vacancy: ${v.title}`, html, text };
}

/** Works out the committee, remembers who was told, then emails them and puts it in their inbox. Call after the response. */
export async function alertCommittee(db: Db, v: VacancyLike, origin: string, exclude: string[] = []): Promise<{ told: number; noEmail: number }> {
  const stats = { told: 0, noEmail: 0 };
  try {
    const committee = await committeeOf(db, v, exclude);
    await db.collection(VACANCIES).updateOne({ vacancyId: v.vacancyId }, { $set: { committeeIds: committee.map((c) => c.memberId), committeeAlertedAt: new Date().toISOString(), meetingBy: meetingByDate(v.vacatedOn) } });
    const org = await db.collection(v.orgType === "club" ? "clubs" : "associations").findOne({ $or: [{ id: v.orgId }, { clubId: v.orgId }, { associationId: v.orgId }, { slug: v.orgId }] }, { projection: { name: 1 } });
    const mail = vacancyEmail(v, origin, String(org?.name ?? "Your club"));
    for (const c of committee) {
      if (c.email.includes("@")) { const r = await sendEmail({ to: c.email, ...mail }).catch(() => ({ success: false })); if (r.success) stats.told++; } else stats.noEmail++;
      await refreshForMember(db, c.memberId, new Date(), true).catch(() => undefined);
    }
  } catch (e) {
    console.error("vacancy alert error:", e);
  }
  return stats;
}

/** The committee's notification for each open vacancy they were told about. */
export function vacancyCandidates(vacancies: VacancyLike[], now: Date): Candidate[] {
  return vacancies.filter((v) => v.status === "open").map((v) => {
    const by = v.meetingBy ?? meetingByDate(v.vacatedOn);
    return {
      dedupeKey: `vacancy:${v.vacancyId}`, level: v.orgType === "association" ? "association" : "club", category: "approvals", type: "vacancy-open",
      title: `Committee vacancy: ${v.title}`, message: `${v.publicMinutes.replace(`${v.title}: `, "")}, vacated ${dayText(v.vacatedOn)}. Call a special meeting to fill it by ${dayText(by)}.`,
      link: "/admin/meetings", eventAt: new Date(by + "T00:00:00Z").toISOString(), expiresAt: new Date(Math.max(now.getTime(), new Date(by + "T00:00:00Z").getTime()) + 14 * DAY).toISOString(),
      ...(v.orgType === "club" ? { clubId: v.orgId } : {}),
    };
  });
}
