import { hasLapsed } from "@/lib/officiating/acceptDeadline";
// Helpers for member umpire self-service (GET/PATCH my-umpire-assignments).

export type UmpireAssignmentRow = {
  fixtureId: string;
  seasonCompetitionId: string;
  owningAssociationId: string;
  slotIndex: number;
  umpireType: string;
  umpireId: string;
  allocationStatus?: string;
  isStandby?: boolean;
  scheduledStart?: string | null;
  venueName?: string | null;
  round?: number;
  fixtureStatus?: string;
  attendance?: string;
  dateAllocated?: string;
};

/**
 * `umpireId` values on fixtures that match this member: their member id plus
 * umpire numbers from active register rows linked to that member.
 */
export function umpireIdKeysFromRegister(
  memberId: string,
  registerRows: Array<{ umpireNumber?: unknown }>,
): Set<string> {
  const ids = new Set<string>([memberId.trim()]);
  for (const r of registerRows) {
    const n = r.umpireNumber;
    if (typeof n === "string" && n.trim()) ids.add(n.trim());
  }
  return ids;
}

/** Build assignment rows for slots where `umpireId` is in `idSet`. */
export function flattenAssignmentsFromFixtures(
  fixtures: unknown[],
  idSet: Set<string>,
): UmpireAssignmentRow[] {
  const assignments: UmpireAssignmentRow[] = [];
  for (const f of fixtures) {
    if (!f || typeof f !== "object") continue;
    const doc = f as Record<string, unknown>;
    const slots = (doc.umpires as unknown[] | null) ?? [];
    if (!Array.isArray(slots)) continue;
    slots.forEach((raw, slotIndex) => {
      const s = raw as {
        umpireId?: string;
        umpireType?: string;
        allocationStatus?: string;
        isStandby?: boolean;
        attendance?: string;
        dateAllocated?: string;
      };
      if (!s?.umpireId || !idSet.has(String(s.umpireId))) return;
      assignments.push({
        fixtureId: String(doc.fixtureId),
        seasonCompetitionId: String(doc.seasonCompetitionId),
        owningAssociationId: String(doc.owningAssociationId ?? ""),
        slotIndex,
        umpireType: String(s.umpireType ?? ""),
        umpireId: String(s.umpireId),
        allocationStatus: s.allocationStatus,
        isStandby: Boolean(s.isStandby),
        scheduledStart: (doc.scheduledStart as string | null | undefined) ?? null,
        venueName: (doc.venueName as string | null | undefined) ?? null,
        round: typeof doc.round === "number" ? doc.round : undefined,
        fixtureStatus: typeof doc.status === "string" ? doc.status : undefined,
        attendance: s.attendance,
        dateAllocated: s.dateAllocated,
      });
    });
  }
  return assignments;
}

/** Merge allocation response fields onto an existing umpire slot document. */
export function mergeUmpireSlotAllocationStatus(
  slot: Record<string, unknown>,
  allocationStatus: "accepted" | "declined",
  nowIso: string,
): Record<string, unknown> {
  return {
    ...slot,
    allocationStatus,
    dateUpdated: nowIso,
    dateAccepted: allocationStatus === "accepted" ? nowIso : null,
    dateDeclined: allocationStatus === "declined" ? nowIso : null,
  };
}

export type DutyOutcome = "lapsed" | "upcoming" | "completed" | "cancelled" | "no_show" | "declined" | "past_unconfirmed";

/** What happened to this duty: the match was cancelled, they declined, they didn't attend, it was done, or it is still ahead. */
export function dutyOutcome(d: { allocationStatus?: string; fixtureStatus?: string; attendance?: string; scheduledStart?: string | null; dateAllocated?: string }, now: Date = new Date()): DutyOutcome {
  if (d.fixtureStatus === "cancelled") return "cancelled";
  if (d.allocationStatus === "declined") return "declined";
  if (d.attendance === "no_show") return "no_show";
  if (d.attendance === "attended" || d.fixtureStatus === "completed") return "completed";
  if (hasLapsed(d, d.scheduledStart, now) && !(d.scheduledStart && Date.parse(d.scheduledStart) < now.getTime())) return "lapsed";
  const t = d.scheduledStart ? Date.parse(d.scheduledStart) : NaN;
  if (Number.isFinite(t) && t < now.getTime() - 6 * 3600_000) return "past_unconfirmed";
  return "upcoming";
}

export const OUTCOME_LABEL: Record<DutyOutcome, string> = {
  lapsed: "Reply window closed", upcoming: "Upcoming", completed: "Completed", cancelled: "Match cancelled", no_show: "Did not attend", declined: "Declined", past_unconfirmed: "Played, awaiting confirmation",
};
