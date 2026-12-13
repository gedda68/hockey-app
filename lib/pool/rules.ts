// lib/pool/rules.ts — the association player pool.
// Players who are not in their association's representative team can be offered to a pool, by age group. An association at the
// SAME level that needs a player for a tournament can ask for one. The player's association releases them (and may set a
// release fee), the asking association accepts, and the player (or a parent, under 18) consents. Everything must be agreed at
// least MIN_NOTICE_DAYS before the tournament. Pure: no database.
import { ageInRange, getEligibilityRange } from "@/types/nominations";

export type Tier = "city" | "state" | "national";
export const TIERS: Tier[] = ["city", "state", "national"];
export const TIER_LABEL: Record<Tier, string> = { city: "City / regional", state: "State", national: "National" };
/** Ages the pool offers by default; an association also gets the age groups its own tournaments and nomination windows use. */
export const DEFAULT_AGE_GROUPS = ["Under 14", "Under 16", "Under 18", "Under 21", "Opens", "Masters 35", "Masters 40", "Masters 45", "Masters 50", "Masters 54"];

/** Pools are for men/boys or women/girls only. Records hold gender in several forms ("Male", "gender-female", "F"). */
export type Gender = "male" | "female";
export function poolGender(raw: unknown): Gender | null {
  const v = String(raw ?? "").trim().toLowerCase().replace(/^gender[-_ ]/, "");
  if (["female", "f", "woman", "women", "girl", "girls"].includes(v)) return "female";
  if (["male", "m", "man", "men", "boy", "boys"].includes(v)) return "male";
  return null;
}
export const GENDER_LABEL: Record<Gender, string> = { male: "Men / boys", female: "Women / girls" };
/** A tournament for one gender takes only that pool; a mixed one takes either. Null when fine. */
export function genderProblem(player: Gender | undefined, tournamentGender: string | undefined): string | null {
  const t = String(tournamentGender ?? "").toLowerCase();
  if (t !== "male" && t !== "female") return null;
  if (player === t) return null;
  return `That tournament is for ${t === "male" ? "men and boys" : "women and girls"}, and this player is in the ${player ? GENDER_LABEL[player].toLowerCase() : "other"} pool`;
}

export const MIN_NOTICE_DAYS = 7;
export const MIN_DETAIL = 20;
export const MAX_RELEASE_FEE_CENTS = 1_000_000;

export type Status = "pending_approval" | "in_pool" | "requested" | "awaiting_acceptance" | "awaiting_consent" | "awaiting_payment" | "loaned" | "declined" | "withdrawn" | "recalled" | "cancelled";
export const isActive = (s: Status) => !["declined", "withdrawn", "recalled", "cancelled"].includes(s);

export interface PoolRequest { associationId: string; associationName?: string; tournamentId?: string; tournamentName: string; tournamentStart: string; requestedBy: string; requestedAt: string; note?: string }
export interface Step { action: string; by: string; byName?: string; at: string; note?: string }
export interface PoolOffer {
  poolId: string; memberId: string; memberName: string; firstName?: string; lastInitial?: string; clubId?: string; clubName?: string; gender?: Gender;
  ageGroup: string; tier: Tier; seasonYear: string;
  /** The association the player belongs to at this tier; it approves the offer and releases the player. */
  associationId: string; associationName?: string; associationLevel: number;
  offeredBy: string; offeredByName?: string; offeredVia: "player" | "club" | "association";
  status: Status; request?: PoolRequest; releaseFeeCents?: number; feePaymentId?: string; consentBy?: string;
  steps: Step[]; createdAt: string; updatedAt: string; completedAt?: string;
}

export interface Actor {
  userId: string; name?: string;
  /** Staff of the association that owns the offer (it approves, releases). */ isOwner: boolean;
  /** Staff of the association that asked for the player. */ isRequester: boolean;
  /** The player, or a parent or guardian of a player under 18. */ isPlayerSide: boolean;
  /** Who made the offer, so they can withdraw it. */ isOfferer: boolean;
}

export type Action = "approve" | "decline_offer" | "withdraw_offer" | "request" | "withdraw_request" | "release" | "refuse_release" | "accept" | "decline" | "consent" | "decline_consent" | "recall" | "cancel_exceptional";
export const ACTIONS: Action[] = ["approve", "decline_offer", "withdraw_offer", "request", "withdraw_request", "release", "refuse_release", "accept", "decline", "consent", "decline_consent", "recall", "cancel_exceptional"];

export interface Input { note?: string; feeCents?: number; tournament?: { tournamentId?: string; title: string; startDate: string; gender?: string }; requesterAssociationId?: string; requesterName?: string; requesterLevel?: number }
export type Applied =
  | { ok: true; patch: Partial<PoolOffer>; unsetRequest?: boolean; step: Step; notify: string; effect?: "fee" | "grant" | "revoke" }
  | { ok: false; status: number; error: string };
const bad = (error: string, status = 400): Applied => ({ ok: false, status, error });

/** Tournament dates are Brisbane calendar days. */
export const tournamentStartMs = (startDate: string) => Date.parse(`${startDate.slice(0, 10)}T00:00:00+10:00`);
/** Why this can't be agreed now: it must be done at least a week before the tournament starts. Null when fine. */
export function noticeProblem(startDate: string | undefined, now = new Date()): string | null {
  if (!startDate || !Number.isFinite(tournamentStartMs(startDate))) return "The tournament has no start date";
  const days = Math.floor((tournamentStartMs(startDate) - now.getTime()) / 86_400_000);
  if (days < MIN_NOTICE_DAYS) return `A player must be approved at least ${MIN_NOTICE_DAYS} days before the tournament starts (${new Date(tournamentStartMs(startDate)).toLocaleDateString("en-AU", { timeZone: "Australia/Brisbane" })}). That is too late now.`;
  return null;
}

/** Is the player in the age group for the season? Uses the same ranges as representative nominations. Unknown birth date: no. */
export function ageEligible(dateOfBirth: string | undefined, ageGroup: string, seasonYear: number, band?: { minAge: number; maxAge: number | null } | null): boolean {
  if (!dateOfBirth || !Number.isFinite(Date.parse(dateOfBirth))) return false;
  const range = band ?? getEligibilityRange(ageGroup);
  if (!range) return false;
  return ageInRange(seasonYear - new Date(dateOfBirth).getFullYear(), range);
}

export interface Nom { windowId: string; status: string; isShadow?: boolean; isReserve?: boolean; ageGroup?: string; season?: string }
export interface Win { windowId: string; associationLevel?: string; ageGroup?: string; seasonYear?: string }
/**
 * Where the player stands in the representative squads this season, for this age group: "selected" (in a full squad at that tier),
 * "shadow" (a reserve or shadow player for their state), or "none". Pure.
 */
export function squadStanding(tier: Tier, noms: Nom[], wins: Win[], ageGroup: string, season: string): "selected" | "shadow" | "none" {
  const byId = new Map(wins.map((w) => [w.windowId, w]));
  let shadow = false, selected = false;
  for (const n of noms) {
    if (!["accepted", "elected"].includes(n.status)) continue;
    const w = byId.get(n.windowId);
    const level = w?.associationLevel;
    if ((n.ageGroup ?? w?.ageGroup) !== ageGroup || String(n.season ?? w?.seasonYear) !== season) continue;
    // The national tier draws on state squads; the others draw on their own tier.
    const want = tier === "national" ? "state" : tier;
    if (level !== want) continue;
    if (n.isShadow || n.isReserve) shadow = true; else selected = true;
  }
  return selected ? "selected" : shadow ? "shadow" : "none";
}

/** May this player be offered? Returns the reason not, or null. */
export function offerProblem(tier: Tier, standing: "selected" | "shadow" | "none", ageGroup: string): string | null {
  if (tier === "national") return standing === "shadow" ? null : standing === "selected" ? `They are in their state's ${ageGroup} squad, so they can't be offered to other states` : `Only players picked as a reserve or shadow player for their state in ${ageGroup} can go in the national pool`;
  return standing === "selected" ? `They are in the full ${ageGroup} squad, so they are not available` : null;
}

/** Two associations are the same level when their tree depth matches; they must also be different associations. */
export const sameLevel = (a: { associationId: string; level: number }, b: { associationId: string; level: number }) => a.level === b.level && a.associationId !== b.associationId;

export const clampFee = (n: unknown) => Math.max(0, Math.min(MAX_RELEASE_FEE_CENTS, Math.round(Number(n) || 0)));

export function applyAction(o: PoolOffer, action: Action, a: Actor, input: Input = {}, now = new Date()): Applied {
  const at = now.toISOString();
  const note = (input.note ?? "").trim();
  const step = (n?: string): Step => ({ action, by: a.userId, ...(a.name ? { byName: a.name } : {}), at, ...(n ? { note: n.slice(0, 500) } : {}) });
  const back = (n: string, notify: string): Applied => ({ ok: true, patch: { status: "in_pool", releaseFeeCents: 0 }, unsetRequest: true, step: step(n), notify });
  const endable = action === "recall" || action === "cancel_exceptional";
  if (!isActive(o.status) || (o.status === "loaned" && !endable)) return bad("This offer is already finished", 409);
  const needReason = (m = MIN_DETAIL) => (note.length < m ? `Give a reason (at least ${m} characters)` : null);
  const late = () => (o.request ? noticeProblem(o.request.tournamentStart, now) : null);

  switch (action) {
    case "approve":
      if (o.status !== "pending_approval") return bad("This offer isn't waiting for approval", 409);
      if (!a.isOwner) return bad("Only the player's own association can approve an offer", 403);
      return { ok: true, patch: { status: "in_pool" }, step: step(note), notify: "approved" };
    case "decline_offer": {
      if (o.status !== "pending_approval") return bad("This offer isn't waiting for approval", 409);
      if (!a.isOwner) return bad("Only the player's own association can decline an offer", 403);
      const p = needReason(); if (p) return bad(p);
      return { ok: true, patch: { status: "declined" }, step: step(note), notify: "offer_declined" };
    }
    case "withdraw_offer":
      if (!(a.isOfferer || a.isPlayerSide || a.isOwner)) return bad("Only the person who made the offer, the player or their association can take them out of the pool", 403);
      if (o.status === "awaiting_payment") return bad("The release fee is waiting to be paid. Withdraw the request first", 409);
      return { ok: true, patch: { status: "withdrawn" }, step: step(note), notify: "offer_withdrawn" };

    case "request": {
      if (o.status !== "in_pool") return bad("This player isn't available in the pool right now", 409);
      if (!a.isRequester) return bad("Only an association at the same level can ask for a player", 403);
      const t = input.tournament;
      if (!t?.title || !t.startDate) return bad("Choose the tournament the player is needed for");
      const p = noticeProblem(t.startDate, now); if (p) return bad(p, 409);
      const gp = genderProblem(o.gender, t.gender); if (gp) return bad(gp, 409);
      return { ok: true, patch: { status: "requested", request: { associationId: String(input.requesterAssociationId), associationName: input.requesterName, ...(t.tournamentId ? { tournamentId: t.tournamentId } : {}), tournamentName: t.title, tournamentStart: t.startDate.slice(0, 10), requestedBy: a.userId, requestedAt: at, ...(note ? { note: note.slice(0, 500) } : {}) } }, step: step(note), notify: "requested" };
    }
    case "withdraw_request":
      if (!o.request || o.status === "in_pool" || o.status === "pending_approval") return bad("There is no request to withdraw", 409);
      if (!a.isRequester) return bad("Only the association that asked can withdraw the request", 403);
      if (o.status === "awaiting_payment") return bad("The player has agreed and the release fee is waiting to be paid", 409);
      return back(note, "request_withdrawn");

    case "release": {
      if (o.status !== "requested") return bad("This request isn't waiting for the player's association", 409);
      if (!a.isOwner) return bad("Only the player's association can release them", 403);
      const l = late(); if (l) return bad(l, 409);
      return { ok: true, patch: { status: "awaiting_acceptance", releaseFeeCents: clampFee(input.feeCents) }, step: step(note), notify: "released" };
    }
    case "refuse_release": {
      if (o.status !== "requested") return bad("This request isn't waiting for the player's association", 409);
      if (!a.isOwner) return bad("Only the player's association can refuse", 403);
      const p = needReason(); if (p) return bad(p);
      return back(note, "release_refused");
    }
    case "accept": {
      if (o.status !== "awaiting_acceptance") return bad("This isn't waiting for the asking association", 409);
      if (!a.isRequester) return bad("Only the association that asked can accept", 403);
      const l = late(); if (l) return bad(l, 409);
      return { ok: true, patch: { status: "awaiting_consent" }, step: step(note), notify: "accepted" };
    }
    case "decline": {
      if (o.status !== "awaiting_acceptance") return bad("This isn't waiting for the asking association", 409);
      if (!a.isRequester) return bad("Only the association that asked can decline", 403);
      const p = needReason(); if (p) return bad(p);
      return back(note, "declined");
    }
    case "consent": {
      if (o.status !== "awaiting_consent") return bad("This isn't waiting for the player's consent", 409);
      if (!a.isPlayerSide) return bad("Only the player, or a parent or guardian if they are under 18, can consent", 403);
      const l = late(); if (l) return bad(l, 409);
      const fee = clampFee(o.releaseFeeCents);
      return fee > 0
        ? { ok: true, patch: { status: "awaiting_payment", consentBy: a.userId }, step: step(note), notify: "fee_due", effect: "fee" }
        : { ok: true, patch: { status: "loaned", consentBy: a.userId, completedAt: at }, step: step(note), notify: "completed", effect: "grant" };
    }
    case "recall": {
      // The player's own association may take the player back, but only a week or more before the tournament. The fee goes back to the player.
      if (!["loaned", "awaiting_payment"].includes(o.status) || !o.request) return bad("There is no agreed loan to recall", 409);
      if (!a.isOwner) return bad("Only the player's own association can recall them", 403);
      const l = noticeProblem(o.request.tournamentStart, now); if (l) return bad(l.replace("A player must be approved", "A player must be recalled"), 409);
      return { ok: true, patch: { status: "recalled", completedAt: at }, step: step(note), notify: "recalled", effect: "revoke" };
    }
    case "cancel_exceptional": {
      // Injury, illness or other exceptional circumstances: any time, fee refunded. The asking association may then ask for someone else (only if a week or more remains).
      if (!["loaned", "awaiting_payment"].includes(o.status) || !o.request) return bad("There is no agreed loan to cancel", 409);
      if (!(a.isPlayerSide || a.isOwner || a.isRequester)) return bad("Only the player (or a parent), their association or the asking association can cancel", 403);
      const p = needReason(); if (p) return bad(p);
      return { ok: true, patch: { status: "cancelled", completedAt: at }, step: step(note), notify: "cancelled", effect: "revoke" };
    }
    case "decline_consent":
      if (o.status !== "awaiting_consent") return bad("This isn't waiting for the player's consent", 409);
      if (!a.isPlayerSide) return bad("Only the player, or a parent or guardian if they are under 18, can decline", 403);
      return back(note, "consent_declined");
  }
  return bad("Unknown action");
}

export function message(kind: string, o: Pick<PoolOffer, "ageGroup" | "associationName" | "releaseFeeCents" | "tier"> & { request?: Pick<PoolRequest, "associationName" | "tournamentName"> }, note?: string): { title: string; message: string } {
  const to = o.request?.associationName ?? "another association", t = o.request?.tournamentName ?? "the tournament", own = o.associationName ?? "your association";
  const fee = `$${((o.releaseFeeCents ?? 0) / 100).toFixed(2)}`;
  switch (kind) {
    case "approved": return { title: "You are in the player pool", message: `${own} approved you for the ${o.ageGroup} player pool. Other associations at the same level can now ask for you.` };
    case "offer_declined": return { title: "Pool offer declined", message: `${own} did not approve you for the ${o.ageGroup} pool. ${note ?? ""}`.trim() };
    case "offer_withdrawn": return { title: "Out of the player pool", message: `You are no longer in the ${o.ageGroup} player pool.` };
    case "requested": return { title: "An association has asked for you", message: `${to} has asked for you to play ${o.ageGroup} for them at ${t}. ${own} decides first, then ${to} confirms, then you are asked to agree.` };
    case "request_withdrawn": return { title: "Request withdrawn", message: `${to} withdrew its request for you. You are back in the pool.` };
    case "release_refused": return { title: "Release refused", message: `${own} has not released you to ${to}. ${note ?? ""} You are back in the pool.`.trim() };
    case "released": return { title: "Released to play", message: `${own} has released you to play ${o.ageGroup} for ${to} at ${t}${(o.releaseFeeCents ?? 0) > 0 ? `, with a release fee of ${fee}` : ""}. ${to} now has to accept.` };
    case "accepted": return { title: "Your agreement is needed", message: `${to} has accepted you for ${t}${(o.releaseFeeCents ?? 0) > 0 ? ` and there is a ${fee} release fee` : ""}. Agree or decline in Player pool. A parent or guardian answers if you are under 18.` };
    case "declined": return { title: "Not taken up", message: `${to} decided not to take you for ${t}. ${note ?? ""} You are back in the pool.`.trim() };
    case "consent_declined": return { title: "You said no", message: `You declined to play ${o.ageGroup} for ${to}. You are back in the pool.` };
    case "recalled": return { title: "Recalled by your association", message: `${own} has recalled you from ${to} for ${t}. ${(o.releaseFeeCents ?? 0) > 0 ? `Your ${fee} release fee is refunded. ` : ""}${note ?? ""}`.trim() };
    case "cancelled": return { title: "Permission cancelled", message: `Your permission to play ${o.ageGroup} for ${to} at ${t} has been cancelled. ${(o.releaseFeeCents ?? 0) > 0 ? `Your ${fee} release fee is refunded. ` : ""}${note ?? ""}`.trim() };
    case "fee_due": return { title: `Release fee of ${fee} to pay`, message: `Pay the ${fee} release fee in My fees and you can play ${o.ageGroup} for ${to} at ${t}.` };
    case "completed": return { title: "You can play for them", message: `You can play ${o.ageGroup} for ${to} at ${t}.` };
    default: return { title: "Player pool update", message: "Your player pool offer changed." };
  }
}
export const newPoolId = () => `pool-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
