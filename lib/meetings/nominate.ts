// lib/meetings/nominate.ts — recording a nomination for a meeting position (shared by members and the Returning Officer).

import type { Db } from "mongodb";
import type { OrgType } from "@/lib/access/matrix";
import { clubRefsFor } from "@/lib/meetings/people";
import { checkNominee, checkPeople, meetingPhase, type MeetingPosition, type MeetingKind, type MeetingStatus } from "@/lib/meetings/meetings";
import { evaluateNomination, isFinancial, newId, nameOf, NOMINATIONS } from "@/lib/meetings/server";

export interface MeetingDoc {
  meetingId: string; orgType: OrgType; orgId: string; kind: MeetingKind; purpose: string; title: string; meetingAt: string;
  status: MeetingStatus; nominationsCloseAt?: string; positions: MeetingPosition[];
  eligibilityCheckedAt?: string; candidatesPublishedAt?: string; resultsDeclaredAt?: string;
  [k: string]: unknown;
}

export interface NominationDoc {
  nominationId: string; meetingId: string; positionId: string; roleKey: string;
  /** Empty when the nominee isn't a member yet (see `nominee`). */
  nomineeId: string; nomineeName: string; nominee?: { name: string; email?: string; mobile?: string; dateOfBirth?: string };
  nominatorId: string; nominatorName: string; seconderId: string; seconderName: string;
  route: "notified" | "floor"; consent: "pending" | "given" | "declined"; seconded: boolean;
  status: "active" | "withdrawn";
  /** Private: the reason never leaves the server for a register match. */
  eligibility: { eligible: boolean; code: string } | null;
  createdAt: string; createdBy: string;
}

/** A nomination counts at the meeting only when consented, seconded, eligible and still standing. */
export const isValid = (n: Pick<NominationDoc, "status" | "consent" | "seconded" | "eligibility">) =>
  n.status === "active" && n.consent === "given" && n.seconded && n.eligibility?.eligible === true;

export interface NewPerson { name: string; email?: string; mobile?: string; dateOfBirth?: string }

/** A nominee who isn't a member yet: can only be checked on age. They must join (financial) before taking the role. */
export function evaluateNewPerson(pos: MeetingPosition, dob: string | undefined, at: string) {
  const d = dob ? new Date(dob) : null;
  const when = new Date(at);
  let age: number | null = null;
  if (d && !Number.isNaN(d.getTime())) { age = when.getUTCFullYear() - d.getUTCFullYear(); if (when.getUTCMonth() < d.getUTCMonth() || (when.getUTCMonth() === d.getUTCMonth() && when.getUTCDate() < d.getUTCDate())) age--; }
  return checkNominee({ financial: true, age, ineligibleForOffice: false, executiveRolesHeld: [] }, pos);
}

export async function submitNomination(
  db: Db,
  meeting: MeetingDoc,
  input: { positionId: string; nomineeId: string; newPerson?: NewPerson; nominatorId: string; seconderId: string; route: "notified" | "floor"; asManager: boolean; by: string },
): Promise<{ ok: true; nomination: NominationDoc } | { ok: false; status: number; error: string }> {
  const pos = meeting.positions.find((p) => p.positionId === input.positionId);
  if (!pos) return { ok: false, status: 404, error: "That position isn't on this meeting" };
  if (meeting.resultsDeclaredAt) return { ok: false, status: 409, error: "Results have been declared" };
  const phase = meetingPhase(meeting);
  if (input.route === "notified" && !input.asManager && phase !== "nominations-open") return { ok: false, status: 409, error: "Nominations are not open" };
  if (input.route === "floor" && !input.asManager) return { ok: false, status: 403, error: "Only the Returning Officer records floor nominations" };
  if (meeting.status === "cancelled") return { ok: false, status: 409, error: "This meeting was cancelled" };
  // Members can only nominate once the notice is out. The Secretary or Returning Officer can log forms that arrive early.
  if (input.route === "floor" && meeting.status === "draft") return { ok: false, status: 409, error: "Floor nominations are taken at the meeting" };
  if (meeting.status === "draft" && !input.asManager) return { ok: false, status: 409, error: "This meeting hasn't been called yet" };

  const np = input.newPerson;
  if (np) {
    if (!input.asManager) return { ok: false, status: 403, error: "Ask the Secretary to log a nomination for someone who isn't a member yet" };
    if (String(np.name ?? "").trim().length < 3) return { ok: false, status: 400, error: "Enter the nominee's full name" };
    if (pos.executive && !np.dateOfBirth) return { ok: false, status: 400, error: "Enter the nominee's date of birth (executive positions need 18 or over)" };
  }
  const bad = checkPeople({ ...input, nomineeId: input.nomineeId || (np ? `new:${np.name.trim().toLowerCase()}` : "") });
  if (bad) return { ok: false, status: 400, error: bad };
  const covered = await clubRefsFor(db, meeting.orgId);
  const ids = [input.nominatorId, input.seconderId, ...(np ? [] : [input.nomineeId])];
  const inClub = await db.collection("members").countDocuments({ memberId: { $in: ids }, $or: [{ clubId: { $in: covered } }, { "membership.clubId": { $in: covered } }] });
  if (inClub !== new Set(ids).size) return { ok: false, status: 400, error: "The nominee, nominator and seconder must all be members of this club" };
  for (const id of [input.nominatorId, input.seconderId]) {
    if (!(await isFinancial(db, id))) return { ok: false, status: 400, error: "The nominator and seconder must be financial members" };
  }
  const existing = np
    ? await db.collection(NOMINATIONS).findOne({ meetingId: meeting.meetingId, positionId: pos.positionId, nomineeId: "", "nominee.name": { $regex: `^${np.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" }, status: "active" })
    : await db.collection(NOMINATIONS).findOne({ meetingId: meeting.meetingId, positionId: pos.positionId, nomineeId: input.nomineeId, status: "active" });
  if (existing) return { ok: false, status: 409, error: "They are already nominated for this position" };

  const ev = np ? { name: np.name.trim().slice(0, 120), ...evaluateNewPerson(pos, np.dateOfBirth, meeting.meetingAt) } : await evaluateNomination(db, { orgType: meeting.orgType, orgId: meeting.orgId }, meeting, pos, input.nomineeId);
  if (!ev) return { ok: false, status: 404, error: "Nominee not found" };
  const people = await db.collection("members").find({ memberId: { $in: [input.nominatorId, input.seconderId] } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray();
  const nm = (id: string) => nameOf(people.find((p) => p.memberId === id));
  const floor = input.route === "floor";
  const nomination: NominationDoc = {
    nominationId: newId("NOM"), meetingId: meeting.meetingId, positionId: pos.positionId, roleKey: pos.roleKey,
    nomineeId: np ? "" : input.nomineeId, nomineeName: ev.name, ...(np ? { nominee: { name: ev.name, email: String(np.email ?? "").slice(0, 160), mobile: String(np.mobile ?? "").slice(0, 40), dateOfBirth: np.dateOfBirth ? String(np.dateOfBirth).slice(0, 10) : undefined } } : {}), nominatorId: input.nominatorId, nominatorName: nm(input.nominatorId),
    seconderId: input.seconderId, seconderName: nm(input.seconderId), route: input.route,
    // On the floor the mover, seconder and nominee are in the room: consent is given in person.
    consent: floor ? "given" : "pending", seconded: floor,
    status: "active", eligibility: { eligible: ev.eligible, code: ev.code }, createdAt: new Date().toISOString(), createdBy: input.by,
  };
  await db.collection(NOMINATIONS).insertOne({ ...nomination });
  return { ok: true, nomination };
}

/** What a manager sees: the reason is hidden when it comes from the Disciplinary Register. */
export function managerView(n: NominationDoc) {
  const { eligibility, ...rest } = n;
  return {
    ...rest,
    valid: isValid(n),
    eligible: eligibility ? eligibility.eligible : null,
    reason: eligibility && !eligibility.eligible && eligibility.code !== "REGISTER" ? eligibility.code : null,
  };
}
