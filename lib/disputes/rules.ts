// lib/disputes/rules.ts — result disputes: who may raise one, for how long, and who decides. Pure (no database).
// A club on either side of a match may dispute its result within DISPUTE_DAYS of the result being entered. While a dispute
// is open the result still counts on the ladder but is shown as "under review". Competition officials decide.

export const DISPUTE_DAYS = 7;
export const MIN_REASON = 20;
export type DisputeStatus = "open" | "info_requested" | "upheld" | "dismissed" | "withdrawn";
export type DisputeAction = "request_info" | "reply" | "uphold" | "dismiss" | "withdraw";

export const RAISER_ROLES = ["club-admin", "club-committee", "coach", "team-manager"];
export const DECIDER_ROLES = ["super-admin", "association-admin", "assoc-competition"];

export interface Person { role: string; clubId?: string | null; associationId?: string | null }

/** When the result was entered: approval if there is one, otherwise submission. */
export function resultEnteredAt(f: { resultApprovedAt?: string | null; resultSubmittedAt?: string | null; resultStatus?: string | null }): string | null {
  if (f.resultStatus !== "submitted" && f.resultStatus !== "approved") return null;
  return f.resultApprovedAt || f.resultSubmittedAt || null;
}

export function windowEnds(enteredAt: string): string {
  return new Date(new Date(enteredAt).getTime() + DISPUTE_DAYS * 86400000).toISOString();
}

export function reasonProblem(reason: unknown): string | null {
  const r = typeof reason === "string" ? reason.trim() : "";
  if (r.length < MIN_REASON) return `Please explain the problem in at least ${MIN_REASON} characters so the competition officials can act on it.`;
  if (r.length > 2000) return "Please keep the explanation under 2000 characters.";
  return null;
}

/** May this person dispute this match's result right now? */
export function canRaise(p: Person, f: { resultApprovedAt?: string | null; resultSubmittedAt?: string | null; resultStatus?: string | null; disputeOpen?: boolean }, clubIds: string[], now: Date = new Date()): { ok: boolean; error?: string } {
  if (!RAISER_ROLES.includes(p.role) || !p.clubId) return { ok: false, error: "Only a club administrator, committee member, coach or team manager can dispute a result." };
  if (!clubIds.includes(p.clubId)) return { ok: false, error: "You can only dispute a match your club played in." };
  const at = resultEnteredAt(f);
  if (!at) return { ok: false, error: "This match has no result to dispute yet." };
  if (f.disputeOpen) return { ok: false, error: "This result is already being reviewed." };
  if (now.getTime() > new Date(windowEnds(at)).getTime()) return { ok: false, error: `Results can only be disputed within ${DISPUTE_DAYS} days. Please contact the association directly.` };
  return { ok: true };
}

/** May this person decide disputes for matches owned by this association? */
export function canDecide(p: Person, owningAssociationId: string, ancestors: string[] = []): boolean {
  if (p.role === "super-admin") return true;
  if (!DECIDER_ROLES.includes(p.role) || !p.associationId) return false;
  return p.associationId === owningAssociationId || ancestors.includes(p.associationId);
}

export function nextStatus(current: DisputeStatus, action: DisputeAction): { ok: true; status: DisputeStatus } | { ok: false; error: string } {
  const live = current === "open" || current === "info_requested";
  if (!live) return { ok: false, error: "This dispute has already been closed." };
  switch (action) {
    case "request_info": return current === "open" ? { ok: true, status: "info_requested" } : { ok: false, error: "More information has already been asked for." };
    case "reply": return current === "info_requested" ? { ok: true, status: "open" } : { ok: false, error: "Nothing has been asked of you." };
    case "uphold": return { ok: true, status: "upheld" };
    case "dismiss": return { ok: true, status: "dismissed" };
    case "withdraw": return { ok: true, status: "withdrawn" };
  }
}

export const isLive = (s: DisputeStatus) => s === "open" || s === "info_requested";

export function statusLabel(s: DisputeStatus): string {
  return { open: "Under review", info_requested: "More information needed", upheld: "Upheld – result corrected", dismissed: "Dismissed – result stands", withdrawn: "Withdrawn" }[s];
}

/** Public wording for a match page banner. */
export function publicBanner(f: { disputeOpen?: boolean }): string | null {
  return f.disputeOpen ? "This result is under review." : null;
}
