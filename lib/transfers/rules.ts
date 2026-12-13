// lib/transfers/rules.ts
// Moving a player between clubs: the new club accepts, the old club releases (or refuses on a stated ground,
// which the association can overrule), and where the association requires it the association clears the
// transfer. A release nobody answers within RELEASE_DAYS is deemed given. Pure: no database.

export type Status = "requested" | "awaiting_release" | "awaiting_clearance" | "awaiting_payment" | "completed" | "refused" | "withdrawn" | "recalled" | "cancelled";
export const isOpen = (s: Status) => s === "requested" || s === "awaiting_release" || s === "awaiting_clearance" || s === "awaiting_payment";

/** "move" changes the player's club. "second_club" lets them also play for another club in one age category for the season. */
export type Kind = "move" | "second_club";
export const AGE_CATEGORIES = ["junior", "senior", "masters"] as const;
export type AgeCategory = (typeof AGE_CATEGORIES)[number];
export const MAX_RELEASE_FEE_CENTS = 1_000_000;

export const RELEASE_DAYS = 14;
export const MIN_DETAIL = 20;
export const MIN_OVERRIDE = 30;
export const REFUSAL_GROUNDS = ["unpaid_fees", "equipment", "disciplinary", "other"] as const;
export type RefusalGround = (typeof REFUSAL_GROUNDS)[number];
export const GROUND_LABEL: Record<RefusalGround, string> = { unpaid_fees: "Fees are still owing", equipment: "Club equipment hasn't been returned", disciplinary: "A disciplinary matter is open", other: "Another reason" };

export type Action = "accept" | "decline" | "release" | "refuse_release" | "override_release" | "deem_release" | "clear" | "refuse_clearance" | "withdraw" | "recall" | "cancel_exceptional";

export interface Step { action: string; by: string; byName?: string; at: string; note?: string }
export interface Transfer {
  transferId: string; memberId: string; memberName?: string; fromClubId: string; fromClubName?: string; toClubId: string; toClubName?: string;
  /** The new club's association. */
  associationId?: string; /** The old club's association, when different. */ fromAssociationId?: string;
  requiresClearance: boolean; /** Associations that must each clear it (those with the setting on), and those that have. */ clearanceAssociations?: string[]; clearedBy?: string[];
  removedFromTeams?: string[]; seasonYear?: string; reason?: string; status: Status;
  /** Absent means a move. */ kind?: Kind; ageCategory?: AgeCategory; /** The division and grade the player will play in at the other club. */ division?: string; grade?: string; /** Set by the releasing club when it releases a second-club request. */ releaseFeeCents?: number; feePaymentId?: string;
  requestedBy: string; requestedByName?: string; releaseWaitingSince?: string; refusal?: { ground: RefusalGround; detail: string };
  steps: Step[]; createdAt: string; updatedAt: string; completedAt?: string;
}

/** Which side of the transfer the person acting is on. A person can be on none (then they can only watch). */
export interface Actor { userId: string; name?: string; isRequester: boolean; isDestination: boolean; isSource: boolean; isAssociation: boolean; isSubject: boolean; /** Associations this person can clear for. */ clearsFor?: string[] }

export interface WindowSettings { transferOpen?: string; transferClose?: string; regOpen?: string; regClose?: string }
/** Why a transfer can't be requested right now; null when it can. Falls back to the registration dates; no dates means no limit. */
export function windowProblem(s: WindowSettings, now = new Date(), who = "The"): string | null {
  const open = s.transferOpen || s.transferClose ? s.transferOpen : s.regOpen;
  const close = s.transferOpen || s.transferClose ? s.transferClose : s.regClose;
  if (open && now < new Date(open)) return `${who} transfer window opens on ${new Date(open).toLocaleDateString("en-AU")}`;
  if (close && now > new Date(close)) return `${who} transfer window closed on ${new Date(close).toLocaleDateString("en-AU")}`;
  return null;
}

export interface NewInput { memberId?: string; toClubId?: string; reason?: string }
export function validateNew(i: NewInput, fromClubId: string | undefined): string[] {
  const p: string[] = [];
  if (!i.memberId) p.push("Choose the player");
  if (!i.toClubId) p.push("Choose the club they are moving to");
  if (!fromClubId) p.push("This player isn't currently registered with a club");
  else if (i.toClubId && i.toClubId === fromClubId) p.push("They are already registered with that club");
  return p;
}

export const releaseDue = (t: Pick<Transfer, "status" | "releaseWaitingSince">, now = new Date()) =>
  t.status === "awaiting_release" && !!t.releaseWaitingSince && now.getTime() - Date.parse(t.releaseWaitingSince) >= RELEASE_DAYS * 86_400_000;

export const RECALL_DAYS = 7;
export interface Input { /** Start of the player's next match for the second club, if any (ISO). A recall needs RECALL_DAYS notice before it. */ nextMatchStart?: string; note?: string; ground?: string; /** The fee the releasing club sets when it releases a second-club request. */ feeCents?: number; /** Unpaid fees the player owes (cents) and to whom; any amount blocks approval. */ owingCents?: number; owingTo?: string }

/** Money owed must be settled before the old club releases, the association overrules or clears, or the move is made. */
export const APPROVALS: Action[] = ["release", "override_release", "deem_release", "clear"];
const dollars = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Associations that still have to clear this transfer. */
export const pendingClearances = (t: Pick<Transfer, "clearanceAssociations" | "clearedBy">) => (t.clearanceAssociations ?? []).filter((a) => !(t.clearedBy ?? []).includes(a));
export type Applied =
  | { ok: true; patch: Partial<Transfer>; step: Step; notify: string; effect?: "move" | "grant" | "fee" | "revoke" }
  | { ok: false; status: number; error: string };
const bad = (error: string, status = 400): Applied => ({ ok: false, status, error });

export function applyAction(t: Transfer, action: Action, a: Actor, input: Input = {}, now = new Date()): Applied {
  const at = now.toISOString();
  const note = (input.note ?? "").trim();
  const step = (n?: string): Step => ({ action, by: a.userId, ...(a.name ? { byName: a.name } : {}), at, ...(n ? { note: n.slice(0, 500) } : {}) });
  if (action === "recall" || action === "cancel_exceptional") {
    // A second-club permission can be ended by the player's own club (a week before their next match, fee refunded) or, for injury,
    // illness or exceptional circumstances, by the player or either club or the association at any time (fee refunded).
    if (t.kind !== "second_club" || !["completed", "awaiting_payment"].includes(t.status)) return bad("There is no second-club permission to end", 409);
    if (action === "recall") {
      if (!a.isSource) return bad("Only the player's own club can recall them", 403);
      if (input.nextMatchStart) {
        const days = Math.floor((Date.parse(input.nextMatchStart) - now.getTime()) / 86_400_000);
        if (days < RECALL_DAYS) return bad(`A player must be recalled at least ${RECALL_DAYS} days before their next match (${new Date(input.nextMatchStart).toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })}). That is too late now.`, 409);
      }
      return { ok: true, patch: { status: "recalled", completedAt: at }, step: step(note), notify: "recalled", effect: "revoke" };
    }
    if (!(a.isRequester || a.isSource || a.isDestination || a.isAssociation)) return bad("You are not part of this permission", 403);
    if (note.length < MIN_DETAIL) return bad(`Give a reason (at least ${MIN_DETAIL} characters)`);
    return { ok: true, patch: { status: "cancelled", completedAt: at }, step: step(note), notify: "cancelled", effect: "revoke" };
  }
  if (!isOpen(t.status)) return bad("This transfer is already finished", 409);
  if (a.isSubject && !a.isRequester) return bad("You can't act on your own transfer", 403);
  if (APPROVALS.includes(action) && (input.owingCents ?? 0) > 0) return bad(`${dollars(input.owingCents!)} in fees${input.owingTo ? ` owing to ${input.owingTo}` : " is owing"} must be paid or waived before this transfer can be approved`, 409);

  // After the last approval the move is made straight away. A second-club permission is granted instead, once any release fee is paid.
  const second = t.kind === "second_club";
  const fee = (patch: Partial<Transfer>) => Math.max(0, Math.min(MAX_RELEASE_FEE_CENTS, Math.round(Number(patch.releaseFeeCents ?? t.releaseFeeCents ?? 0))));
  const done = (patch: Partial<Transfer>, notify: string, n?: string): Applied => {
    if (!second) return { ok: true, patch: { ...patch, status: "completed", completedAt: at }, step: step(n), notify, effect: "move" };
    return fee(patch) > 0
      ? { ok: true, patch: { ...patch, status: "awaiting_payment" }, step: step(n), notify: "fee_due", effect: "fee" }
      : { ok: true, patch: { ...patch, status: "completed", completedAt: at }, step: step(n), notify, effect: "grant" };
  };
  const afterRelease = (patch: Partial<Transfer>, n?: string): Applied => {
    const p = second ? { ...patch, releaseFeeCents: Math.max(0, Math.min(MAX_RELEASE_FEE_CENTS, Math.round(Number(input.feeCents ?? 0)))) } : patch;
    return t.requiresClearance && pendingClearances(t).length ? { ok: true, patch: { ...p, status: "awaiting_clearance" }, step: step(n), notify: "released" } : done(p, "completed", n);
  };

  switch (action) {
    case "withdraw":
      if (!a.isRequester) return bad("Only the person who asked for the transfer can withdraw it", 403);
      return { ok: true, patch: { status: "withdrawn" }, step: step(note), notify: "withdrawn" };

    case "accept":
      if (t.status !== "requested") return bad("The new club has already answered", 409);
      if (!a.isDestination) return bad("Only the new club can accept", 403);
      return { ok: true, patch: { status: "awaiting_release", releaseWaitingSince: at }, step: step(note), notify: "accepted" };
    case "decline":
      if (t.status !== "requested") return bad("The new club has already answered", 409);
      if (!a.isDestination) return bad("Only the new club can decline", 403);
      if (note.length < MIN_DETAIL) return bad(`Give a reason (at least ${MIN_DETAIL} characters)`);
      return { ok: true, patch: { status: "refused" }, step: step(note), notify: "declined" };

    case "release":
      if (t.status !== "awaiting_release") return bad("This transfer isn't waiting for the old club", 409);
      if (!a.isSource) return bad("Only the player's current club can release them", 403);
      return afterRelease({}, note);
    case "refuse_release": {
      if (t.status !== "awaiting_release") return bad("This transfer isn't waiting for the old club", 409);
      if (!a.isSource) return bad("Only the player's current club can refuse", 403);
      if (!(REFUSAL_GROUNDS as readonly string[]).includes(String(input.ground))) return bad("Choose a ground for refusing");
      if (note.length < MIN_DETAIL) return bad(`Explain the ground (at least ${MIN_DETAIL} characters)`);
      return { ok: true, patch: { refusal: { ground: input.ground as RefusalGround, detail: note.slice(0, 500) } }, step: step(`${input.ground}: ${note}`), notify: "release_refused" };
    }
    case "override_release":
      if (t.status !== "awaiting_release" || !t.refusal) return bad("There is no refusal to overrule", 409);
      if (!a.isAssociation) return bad("Only the association can overrule a refusal", 403);
      if (note.length < MIN_OVERRIDE) return bad(`Give your reasons (at least ${MIN_OVERRIDE} characters)`);
      return afterRelease({}, `Overruled: ${note}`);
    case "deem_release":
      if (!releaseDue(t, now)) return bad(`The old club has ${RELEASE_DAYS} days to answer`, 409);
      if (t.refusal) return bad("The old club refused, so the association must decide", 409);
      if (!a.isAssociation && !a.isDestination) return bad("Only the new club or the association can do this", 403);
      return afterRelease({}, `No reply from the old club within ${RELEASE_DAYS} days`);

    case "clear":
      if (t.status !== "awaiting_clearance") return bad("This transfer isn't waiting for clearance", 409);
      {
        const mine = pendingClearances(t).filter((x) => (a.clearsFor ?? []).includes(x));
        if (!mine.length) return bad(pendingClearances(t).length ? "Only an association that still has to clear this transfer can do so" : "This transfer has been cleared", 403);
        const clearedBy = [...(t.clearedBy ?? []), ...mine];
        const left = pendingClearances({ clearanceAssociations: t.clearanceAssociations, clearedBy });
        return left.length ? { ok: true, patch: { clearedBy }, step: step(note), notify: "cleared_one" } : done({ clearedBy }, "completed", note);
      }
    case "refuse_clearance":
      if (t.status !== "awaiting_clearance") return bad("This transfer isn't waiting for clearance", 409);
      if (!a.isAssociation) return bad("Only the association can refuse clearance", 403);
      if (note.length < MIN_OVERRIDE) return bad(`Give your reasons (at least ${MIN_OVERRIDE} characters)`);
      return { ok: true, patch: { status: "refused" }, step: step(note), notify: "clearance_refused" };
  }
  return bad("Unknown action");
}

export function message(kind: string, t: Pick<Transfer, "fromClubName" | "toClubName"> & Partial<Pick<Transfer, "kind" | "releaseFeeCents" | "ageCategory" | "division">>, note?: string): { title: string; message: string } {
  const to = t.toClubName ?? "the new club", from = t.fromClubName ?? "your current club";
  if (t.kind === "second_club") {
    const cat = t.division ?? t.ageCategory ?? "";
    const fee = `$${((t.releaseFeeCents ?? 0) / 100).toFixed(2)}`;
    switch (kind) {
      case "requested": return { title: "Request to play for another club", message: `A request for you to also play ${cat} for ${to} has been made. ${to} answers first, then ${from} releases you.` };
      case "accepted": return { title: "Other club accepted", message: `${to} accepted. ${from} now has ${RELEASE_DAYS} days to release you.` };
      case "declined": return { title: "Request declined", message: `${to} declined. ${note ?? ""}`.trim() };
      case "recalled": return { title: "Recalled by your club", message: `${from} has recalled you from ${to}. ${(t.releaseFeeCents ?? 0) > 0 ? `Your ${fee} release fee is refunded. ` : ""}${note ?? ""}`.trim() };
      case "cancelled": return { title: "Permission cancelled", message: `Your permission to play ${cat} for ${to} has been cancelled. ${(t.releaseFeeCents ?? 0) > 0 ? `Your ${fee} release fee is refunded. ` : ""}${note ?? ""}`.trim() };
      case "release_refused": return { title: "Release refused", message: `${from} hasn't released you to play ${cat} for ${to}. ${note ?? ""} The association can review this.`.trim() };
      case "fee_due": return { title: `Release fee of ${fee} to pay`, message: `${from} has released you to play ${cat} for ${to}. Pay the ${fee} release fee in My fees and you can play.` };
      case "completed": return { title: "You can play for both clubs", message: `You can now play ${cat} for ${to} this season as well as for ${from}.` };
      default: return { title: "Request withdrawn", message: "The request to play for another club was withdrawn." };
    }
  }
  switch (kind) {
    case "requested": return { title: "Transfer requested", message: `Your transfer to ${to} has been requested. ${to} answers first, then ${from} releases you.` };
    case "accepted": return { title: "New club accepted", message: `${to} accepted. ${from} now has ${RELEASE_DAYS} days to release you.` };
    case "declined": return { title: "Transfer declined", message: `${to} declined. ${note ?? ""}`.trim() };
    case "released": return { title: "Released by your club", message: `${from} released you. The association now has to clear the transfer.` };
    case "release_refused": return { title: "Release refused", message: `${from} hasn't released you. ${note ?? ""} The association can review this.`.trim() };
    case "clearance_refused": return { title: "Clearance refused", message: `The association did not clear the transfer. ${note ?? ""}`.trim() };
    case "cleared_one": return { title: "Cleared by one association", message: "One association has cleared the transfer. The other still has to." };
    case "completed": return { title: "Transfer complete", message: `You are now registered with ${to}.` };
    default: return { title: "Transfer withdrawn", message: "The transfer request was withdrawn." };
  }
}
export const newTransferId = () => `trf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
