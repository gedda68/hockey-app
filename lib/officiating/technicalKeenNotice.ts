// lib/officiating/technicalKeenNotice.ts — tells the people who allocate officials when a technical official puts their
// hand up for a role ("keen"). They are told once per person and role; someone who withdraws and puts their hand up
// again is told again. Best effort: a failure never blocks the person's own action.
import type { Db } from "mongodb";
import { coordinatorEmails, coordinatorMemberIds } from "@/lib/officiating/coordinators";
import { sendEmail, APP_URL } from "@/lib/email/client";
import { notifyMember } from "@/lib/exemptions/notify";

type Doc = Record<string, unknown>;

/** Tell the coordinators only when this is new: no earlier record, or an earlier one that was withdrawn. */
export function shouldNotify(prev: Record<string, unknown> | null | undefined): boolean {
  return !prev || !!prev.withdrawnAt;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function keenEmail(i: { official: string; roleLabel: string; competitionName: string; open: number; seasonCompetitionId: string; associationId: string }): { subject: string; html: string; text: string } {
  const link = `${APP_URL}/admin/associations/${encodeURIComponent(i.associationId)}/competition-panel/${encodeURIComponent(i.seasonCompetitionId)}`;
  const spots = i.open === 1 ? "1 place" : `${i.open} places`;
  const line = `${i.official} says they can do ${i.roleLabel} for ${i.competitionName}. ${spots} still to fill.`;
  return {
    subject: `${i.official} can do ${i.roleLabel}: ${i.competitionName}`,
    html: `<p>${esc(line)}</p><p>Open the competition's officials tab to appoint them; they appear there as "keen".</p><p><a href="${link}">Open the competition</a></p>`,
    text: `${line} Open the competition's officials tab to appoint them: ${link}`,
  };
}

export async function notifyTechnicalKeen(db: Db, i: { memberId: string; associationId: string; seasonCompetitionId: string; competitionName: string; roleLabel: string; open: number }): Promise<number> {
  try {
    const m = (await db.collection("members").findOne({ memberId: i.memberId }, { projection: { "personalInfo.firstName": 1, "personalInfo.lastName": 1 } })) as Doc | null;
    const pi = (m?.personalInfo ?? {}) as Doc;
    const official = `${String(pi.firstName ?? "")} ${String(pi.lastName ?? "")}`.trim() || "A technical official";
    const mail = keenEmail({ official, roleLabel: i.roleLabel, competitionName: i.competitionName, open: i.open, seasonCompetitionId: i.seasonCompetitionId, associationId: i.associationId });
    let sent = 0;
    for (const to of await coordinatorEmails(db, i.associationId)) {
      const r = await sendEmail({ to, ...mail }).catch(() => ({ success: false }));
      if (r.success) sent++;
    }
    // The in-app bell as well, so coordinators who don't read email still see it.
    const panel = `/admin/associations/${encodeURIComponent(i.associationId)}/competition-panel/${encodeURIComponent(i.seasonCompetitionId)}`;
    for (const id of await coordinatorMemberIds(db, i.associationId)) {
      await notifyMember(db, id, { key: `${i.seasonCompetitionId}:${i.memberId}:${i.roleLabel}:${Date.now()}`, title: mail.subject, message: `${official} says they can do ${i.roleLabel} for ${i.competitionName}.`, link: panel, type: "technical-keen" }).catch(() => undefined);
    }
    return sent;
  } catch (e) {
    console.error("notifyTechnicalKeen failed:", e);
    return 0;
  }
}
