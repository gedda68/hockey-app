// lib/officiating/payLifecycle.ts — where each paid service (an umpire's match, a technical official's duty) is up to,
// from being allocated through to being paid, plus the paid / outstanding totals a person sees on their own site.

export type PayStage = "allocated" | "accepted" | "completed" | "approved" | "paid" | "declined" | "cancelled" | "no_show";
export const PAY_STAGES: PayStage[] = ["allocated", "accepted", "completed", "approved", "paid"];
export const STAGE_LABEL: Record<PayStage, string> = { allocated: "Allocated", accepted: "Accepted", completed: "Completed", approved: "Approved for pay", paid: "Paid", declined: "Declined", cancelled: "Cancelled", no_show: "Did not attend" };

export interface StageInput {
  allocationStatus?: string | null;     // assigned | accepted | declined
  fixtureStatus?: string | null;        // scheduled | in_progress | completed | cancelled | postponed
  attendance?: string | null;           // attended | no_show (marked by the association)
  lineStatus?: string | null;           // pending | approved | paid  (the pay line, once one exists)
}

/** One service's stage. A paid line always wins; then approval; a finished match is completed; else how they answered. */
export function stageOf(i: StageInput): PayStage {
  if (i.lineStatus === "paid") return "paid";
  if (i.allocationStatus === "declined") return "declined";
  if (i.attendance === "no_show") return "no_show";
  if (i.fixtureStatus === "cancelled") return "cancelled";
  if (i.lineStatus === "approved") return "approved";
  if (i.fixtureStatus === "completed") return "completed";
  if (i.allocationStatus === "accepted") return "accepted";
  return "allocated";
}

export interface PayItem {
  key: string;
  fixtureId: string;
  associationId: string;
  associationName?: string;
  description: string;
  role: string;
  matchLevel?: string;
  scheduledStart?: string | null;
  stage: PayStage;
  amountCents: number | null;     // null: no rate found yet
  estimated: boolean;             // true when read from the rate card because no pay line exists yet
  paidAt?: string | null;
  attended?: boolean;
  /** "umpire", "technical" or "service" (a paid duty that isn't a match). */
  kind?: "umpire" | "technical" | "service";
}

export interface PayTotals { paidCents: number; outstandingCents: number; upcomingCents: number; unpricedCount: number }
const sum = (items: PayItem[], f: (i: PayItem) => boolean) => items.filter(f).reduce((s, i) => s + (i.amountCents ?? 0), 0);

/**
 * paid: money received. outstanding: done (or approved) but not yet paid, i.e. the organisation owes it.
 * upcoming: allocated or accepted, not yet worked. Declined and cancelled count for nothing.
 */
export function totalsOf(items: PayItem[]): PayTotals {
  return {
    paidCents: sum(items, (i) => i.stage === "paid"),
    outstandingCents: sum(items, (i) => i.stage === "completed" || i.stage === "approved"),
    upcomingCents: sum(items, (i) => i.stage === "allocated" || i.stage === "accepted"),
    unpricedCount: items.filter((i) => i.amountCents == null && i.stage !== "declined" && i.stage !== "cancelled" && i.stage !== "no_show").length,
  };
}

export interface OrgTotals extends PayTotals { associationId: string; associationName: string; count: number }
/** Totals for each organisation that owes this person money. */
export function totalsByOrg(items: PayItem[]): OrgTotals[] {
  const by = new Map<string, PayItem[]>();
  for (const i of items) by.set(i.associationId, [...(by.get(i.associationId) ?? []), i]);
  return [...by.entries()].map(([associationId, list]) => ({ associationId, associationName: list[0].associationName || associationId, count: list.length, ...totalsOf(list) })).sort((a, b) => b.outstandingCents - a.outstandingCents || a.associationName.localeCompare(b.associationName));
}

export const centsLabel = (c: number): string => `$${(c / 100).toFixed(2)}`;
