// lib/meetings/elect.ts — turning an election result into a role for a member.
// Shared by declaring results and by completing the appointment of someone who had to join the club first.

import type { Db } from "mongodb";
import { createAppointment } from "@/lib/access/createAppointment";
import { termEnd, type ElectionMethod, type MeetingPosition } from "@/lib/meetings/meetings";
import { newId, POSITION_TERMS, VACANCIES } from "@/lib/meetings/server";
import type { MeetingDoc } from "@/lib/meetings/nominate";

type By = Parameters<typeof createAppointment>[1];

export async function electPerson(
  db: Db, by: By, me: string, meeting: MeetingDoc, pos: MeetingPosition, memberId: string, name: string, method: ElectionMethod,
): Promise<{ status: "invited" | "re-elected" } | { status: "failed"; error: string }> {
  const end = termEnd(meeting.meetingAt, pos);
  const holding = await db.collection("members").findOne({ memberId, roleHoldings: { $elemMatch: { roleKey: pos.roleKey, orgId: meeting.orgId, status: { $in: [null, "active"] } } } }, { projection: { memberId: 1 } });
  let status: "invited" | "re-elected" = "invited";
  if (holding) {
    // Returning holder: carry the role on to the new term.
    await db.collection("members").updateOne(
      { memberId },
      { $set: { "roleHoldings.$[h].expiresAt": new Date(end + "T23:59:59.000Z").toISOString(), "roleHoldings.$[h].termLabel": meeting.title } },
      { arrayFilters: [{ "h.roleKey": pos.roleKey, "h.orgId": meeting.orgId }] },
    );
    status = "re-elected";
  } else {
    const r = await createAppointment(db, by, { roleKey: pos.roleKey, memberId }, { termLabel: meeting.title, expiresAt: end, fromMeeting: true });
    if (!r.ok) return { status: "failed", error: r.error };
  }
  await db.collection(POSITION_TERMS).updateMany(
    { orgId: meeting.orgId, roleKey: pos.roleKey, memberId: { $ne: memberId }, endDate: null, scheduledEndDate: { $lte: new Date(new Date(meeting.meetingAt).getTime() + 86_400_000).toISOString() } },
    { $set: { endDate: meeting.meetingAt, endReason: "TERM_EXPIRED" } },
  );
  await db.collection(POSITION_TERMS).insertOne({
    termId: newId("TRM"), orgType: meeting.orgType, orgId: meeting.orgId, roleKey: pos.roleKey, positionId: pos.positionId, memberId, memberName: name,
    startDate: meeting.meetingAt, scheduledEndDate: new Date(end + "T23:59:59.000Z").toISOString(), endDate: null,
    appointedAt: meeting.meetingId, method, isCasualVacancyFill: !!pos.remainderEnds, endReason: null, createdAt: new Date().toISOString(), createdBy: me,
  });
  if (pos.vacancyId) await db.collection(VACANCIES).updateOne({ vacancyId: pos.vacancyId }, { $set: { status: "filled", filledAt: new Date().toISOString(), filledByMeetingId: meeting.meetingId, filledById: memberId } });
  return { status };
}
