// lib/exemptions/rules.ts
// Exemption requests: why a player can't meet a selection commitment (trials, camps, matches), what proof each
// reason needs, and how a request moves through decision, second acceptance and appeal. Pure: no database.

export const REASONS = ["medical", "work-school", "higher-honours", "holiday", "personal", "other"] as const;
export type Reason = (typeof REASONS)[number];

export interface ReasonRule {
  label: string;
  /** Needs at least one image or PDF (certificate, letter, selection notice). */
  evidenceRequired: boolean;
  evidenceHint: string;
  /** Needs a second, different reviewer to accept after the first approves. */
  secondAcceptance: boolean;
}

export const REASON_RULES: Record<Reason, ReasonRule> = {
  medical: { label: "Medical", evidenceRequired: true, evidenceHint: "Medical certificate", secondAcceptance: false },
  "work-school": { label: "Work or school commitment", evidenceRequired: true, evidenceHint: "Letter or roster from employer or school", secondAcceptance: false },
  "higher-honours": { label: "Higher honours (state / national)", evidenceRequired: true, evidenceHint: "Selection notice, commitment or recommendation from the higher team", secondAcceptance: false },
  holiday: { label: "Holiday", evidenceRequired: false, evidenceHint: "Booking confirmation (optional)", secondAcceptance: true },
  personal: { label: "Personal reasons", evidenceRequired: false, evidenceHint: "None needed", secondAcceptance: false },
  other: { label: "Other", evidenceRequired: false, evidenceHint: "Anything that helps (optional)", secondAcceptance: false },
};

export const MIN_STATEMENT = 10;
export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Evidence is deleted this many months after the request is decided (or withdrawn). */
export const RETENTION_MONTHS = 12;

export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;

/** Checks the file's own first bytes, not just the type the browser claimed. */
export function sniffMime(bytes: Uint8Array): (typeof ALLOWED_MIME)[number] | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "application/pdf";
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

export interface RequestInput { reason?: string; statement?: string; from?: string; to?: string; evidenceCount: number }

/** Returns a list of problems; empty means the request may be lodged. */
export function validateRequest(i: RequestInput): string[] {
  const problems: string[] = [];
  const rule = REASON_RULES[i.reason as Reason];
  if (!rule) return ["Choose a reason"];
  if ((i.statement ?? "").trim().length < MIN_STATEMENT) problems.push("Write a short statement explaining the reason");
  if (rule.evidenceRequired && i.evidenceCount < 1) problems.push(`${rule.label} needs supporting evidence: ${rule.evidenceHint.toLowerCase()} (image or PDF)`);
  if (i.evidenceCount > MAX_FILES) problems.push(`At most ${MAX_FILES} files`);
  const f = i.from ? Date.parse(i.from) : NaN, t = i.to ? Date.parse(i.to) : NaN;
  if (!Number.isFinite(f) || !Number.isFinite(t)) problems.push("Give the dates the exemption covers");
  else if (t < f) problems.push("The end date is before the start date");
  return problems;
}

export type Status = "requested" | "awaiting-second" | "approved" | "declined" | "appealed" | "appeal-upheld" | "appeal-dismissed" | "withdrawn";

export const isInEffect = (s: Status) => s === "approved" || s === "appeal-upheld";
export const isOpen = (s: Status) => s === "requested" || s === "awaiting-second" || s === "appealed";

export interface Step { action: string; by: string; byName?: string; at: string; reason?: string }

export type Action = "approve" | "decline" | "second-accept" | "second-decline" | "withdraw" | "appeal" | "uphold-appeal" | "dismiss-appeal";

export interface Ctx { actor: string; isRequester: boolean; isReviewer: boolean; steps: Step[]; reason: Reason; reasonText?: string }

/** The step a reviewer made earlier, if any (for four-eyes checks). */
const by = (steps: Step[], ...actions: string[]) => steps.filter((s) => actions.includes(s.action)).map((s) => s.by);

/** Next status, or an error. Decisions need a written reason; nobody decides their own request or reviews twice. */
export function transition(status: Status, action: Action, ctx: Ctx): { ok: true; status: Status } | { ok: false; error: string } {
  const needsReason = ["decline", "second-decline", "appeal", "uphold-appeal", "dismiss-appeal"].includes(action);
  if (needsReason && !(ctx.reasonText ?? "").trim()) return { ok: false, error: "A written reason is required" };
  const bad = (error: string) => ({ ok: false as const, error });
  const rule = REASON_RULES[ctx.reason];

  switch (action) {
    case "withdraw":
      if (!ctx.isRequester) return bad("Only the person who asked can withdraw it");
      return isOpen(status) ? { ok: true, status: "withdrawn" } : bad("This request is already decided");
    case "appeal":
      if (!ctx.isRequester) return bad("Only the person who asked can appeal");
      return status === "declined" ? { ok: true, status: "appealed" } : bad("Only a declined request can be appealed");
    case "approve":
    case "decline":
      if (status !== "requested") return bad("This request is not waiting for a first decision");
      if (!ctx.isReviewer || ctx.isRequester) return bad("You can't decide this request");
      if (action === "decline") return { ok: true, status: "declined" };
      return { ok: true, status: rule.secondAcceptance ? "awaiting-second" : "approved" };
    case "second-accept":
    case "second-decline":
      if (status !== "awaiting-second") return bad("This request is not waiting for a second acceptance");
      if (!ctx.isReviewer || ctx.isRequester) return bad("You can't decide this request");
      if (by(ctx.steps, "approve").includes(ctx.actor)) return bad("A different reviewer must give the second acceptance");
      return { ok: true, status: action === "second-accept" ? "approved" : "declined" };
    case "uphold-appeal":
    case "dismiss-appeal":
      if (status !== "appealed") return bad("This request has not been appealed");
      if (!ctx.isReviewer || ctx.isRequester) return bad("You can't decide this appeal");
      if (by(ctx.steps, "decline", "second-decline").includes(ctx.actor)) return bad("The appeal must be decided by someone who did not decline the request");
      return { ok: true, status: action === "uphold-appeal" ? "appeal-upheld" : "appeal-dismissed" };
  }
}

/** When the evidence may be deleted: RETENTION_MONTHS after the request is finished. */
export function retainUntil(from: Date): string {
  const d = new Date(from);
  d.setMonth(d.getMonth() + RETENTION_MONTHS);
  return d.toISOString();
}
