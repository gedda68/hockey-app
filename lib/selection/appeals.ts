// lib/selection/appeals.ts
// Appeals against selection decisions. A player who nominated and was not selected (or whose nomination was
// declined) can appeal once the squad is published, within APPEAL_DAYS. The appeal is decided by someone with
// no part in the selection: not the panel, not whoever finalised or ratified the squad, and not someone with
// a conflict with the player. A parent or guardian can appeal for a child. Pure: no database.

export const GROUNDS = ["process_error", "conflict_of_interest", "eligibility_error", "new_information"] as const;
export type Ground = (typeof GROUNDS)[number];
export const GROUND_LABEL: Record<Ground, string> = {
  process_error: "The selection process wasn't followed",
  conflict_of_interest: "Someone with a conflict of interest took part",
  eligibility_error: "I was wrongly treated as ineligible",
  new_information: "There is new information the panel didn't have",
};

export const APPEAL_DAYS = 14;
export const MIN_STATEMENT = 50;
export const MIN_REASON = 30;

export type Status = "lodged" | "upheld" | "dismissed" | "withdrawn";
export const isOpen = (s: Status) => s === "lodged";

export interface AppealStep { action: string; by: string; byName?: string; at: string; note?: string }
export interface Appeal {
  appealId: string; windowId: string; nominationId: string; memberId: string; memberName?: string; clubId?: string;
  scopeType?: string; scopeId?: string; ground: Ground; statement: string; status: Status; lodgedBy: string; lodgedByName?: string;
  decision?: { outcome: "upheld" | "dismissed"; reason: string; remedy?: string; by: string; byName?: string; at: string };
  steps: AppealStep[]; createdAt: string; updatedAt: string;
}

const DAY = 86_400_000;
export const deadline = (publishedAt: string): string => new Date(Date.parse(publishedAt) + APPEAL_DAYS * DAY).toISOString();

export interface WindowLite { status: string; publishedAt?: string; category?: string }
export interface NominationLite { nominationId: string; status: string; squadOrder?: number | null }

/** Why this nomination can't be appealed; null when it can. */
export function appealProblem(win: WindowLite, nom: NominationLite, existing: Pick<Appeal, "status">[], now = new Date(), appealsEnabled = true): string | null {
  if (!appealsEnabled) return "The chair of the selection panel hasn't opened appeals for this squad";
  if (win.status !== "published") return "Appeals open once the squad has been published";
  const pub = win.publishedAt ? Date.parse(win.publishedAt) : NaN;
  if (Number.isFinite(pub) && now.getTime() > pub + APPEAL_DAYS * DAY) return `The ${APPEAL_DAYS}-day appeal period has ended`;
  if (nom.squadOrder != null) return "You were selected, so there is nothing to appeal";
  if (!["accepted", "rejected", "declined"].includes(nom.status)) return "Only a nomination that was considered can be appealed";
  if (existing.some((a) => a.status !== "withdrawn")) return "An appeal has already been lodged for this nomination";
  return null;
}

export interface LodgeInput { ground?: string; statement?: string }
export function validateLodge(i: LodgeInput): string[] {
  const p: string[] = [];
  if (!(GROUNDS as readonly string[]).includes(String(i.ground))) p.push("Choose the ground for your appeal");
  if ((i.statement ?? "").trim().length < MIN_STATEMENT) p.push(`Explain your appeal (at least ${MIN_STATEMENT} characters)`);
  return p;
}

export interface Reviewer { userId: string; memberId?: string }
export interface Involvement { panelMemberIds: string[]; finalisedBy?: string; ratifiedBy?: string; conflicted: boolean }

/** Why this person can't decide the appeal; null when they can. */
export function reviewerProblem(r: Reviewer, a: Pick<Appeal, "memberId" | "lodgedBy">, inv: Involvement): string | null {
  if (r.userId === a.lodgedBy || (r.memberId && r.memberId === a.memberId) || r.userId === a.memberId) return "You can't decide your own appeal";
  if (inv.panelMemberIds.some((id) => id === r.memberId || id === r.userId)) return "You were on the selection panel, so you can't decide this appeal";
  if (r.userId === inv.finalisedBy || r.userId === inv.ratifiedBy) return "You finalised or ratified this squad, so you can't decide this appeal";
  if (inv.conflicted) return "You have a conflict with this player, so someone else must decide";
  return null;
}

export interface DecideInput { outcome?: string; reason?: string; remedy?: string }
export function validateDecision(i: DecideInput): string[] {
  const p: string[] = [];
  if (!["upheld", "dismissed"].includes(String(i.outcome))) p.push("Choose upheld or dismissed");
  if ((i.reason ?? "").trim().length < MIN_REASON) p.push(`Give your reasons (at least ${MIN_REASON} characters)`);
  if (i.outcome === "upheld" && (i.remedy ?? "").trim().length < 10) p.push("Say what should happen next (for example, the panel reconsiders)");
  return p;
}

export const newAppealId = () => `apl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
