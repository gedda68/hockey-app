// lib/nominations/evaluateEligibility.ts
// THE rule set for "may this person be in this nomination window?". Pure: give it the window and the facts
// about the person; it says what blocks them and what only deserves a look. The nomination form, the submit
// route, the old nomination route, the eligible-players list and the accept decision all call this, so a rule
// is written once and cannot drift between them.

import type { NominationWindow, EligibilitySnapshot } from "@/types/nominations";
import { ageInRange, calcAgeForSeason } from "@/types/nominations";
import { holdsSafety, meetsLevel, SAFETY_SCHEMES, type CredentialLike } from "@/lib/credentials/rules";
import { blueCardStatus, requiresBlueCard, type BlueCardStatus } from "@/lib/members/blueCard";

export type IssueCode =
  | "AGE" | "NO_DOB" | "GENDER" | "FINANCIAL" | "BANNED" | "SUSPENDED" | "BLUE_CARD" | "POSITION_CLASH" | "GENDER_UNKNOWN" | "ACCREDITATION" | "SAFETY_MISSING";

export interface Issue { code: IssueCode; message: string }

export interface EligibilityFacts {
  dateOfBirth?: string | null;
  gender?: string | null;
  /** null = not checked / not applicable */
  financial?: boolean | null;
  banned?: boolean;
  suspended?: boolean;
  /** The member document, used for the blue card rule (roles, DOB, card). */
  member?: Record<string, unknown> | null;
  holdsSameRoleElsewhere?: boolean;
  /** The member's credentials (any status); needed when the window sets requirements. */
  credentials?: CredentialLike[];
  /** An approved exemption covers the accreditation requirement for this window. */
  accreditationExempt?: boolean;
  /** Current rank of the window's required level (the ladder may have changed since the window was made). */
  accreditationMinRank?: number;
  now?: Date;
}

export interface EligibilityResult {
  eligible: boolean;
  blocks: Issue[];
  warnings: Issue[];
  blueCard?: BlueCardStatus;
  snapshot: EligibilitySnapshot;
}

/** "Male", "M", "man" -> "male"; anything unrecognised -> null. */
export function normaliseGender(g: unknown): "male" | "female" | null {
  const s = String(g ?? "").trim().toLowerCase();
  if (["m", "male", "man", "boy", "men"].includes(s)) return "male";
  if (["f", "female", "woman", "girl", "women"].includes(s)) return "female";
  return null;
}

/**
 * `stage` matters only for the blue card: it is a warning when someone is nominated (they can sort it out
 * while the window is open) and a block when the nomination is accepted (a role must not start without it).
 */
export function evaluateEligibility(win: NominationWindow, facts: EligibilityFacts, stage: "nominate" | "decide" = "nominate"): EligibilityResult {
  const blocks: Issue[] = [];
  const warnings: Issue[] = [];
  const label = win.ageGroup ?? win.title;

  // Age (birth-year window), for playing nominations
  const playing = win.category === "rep-team" || win.category === "grade-pref";
  if (playing && (win.minBirthYear || win.maxBirthYear)) {
    const born = facts.dateOfBirth ? new Date(facts.dateOfBirth).getFullYear() : NaN;
    if (!Number.isFinite(born)) {
      blocks.push({ code: "NO_DOB", message: "No date of birth on record, so age eligibility can't be checked" });
    } else if ((win.minBirthYear && born < win.minBirthYear) || (win.maxBirthYear && born > win.maxBirthYear)) {
      blocks.push({ code: "AGE", message: `Not age-eligible for ${label} in ${win.seasonYear} (born ${born})` });
    }
  }

  // Gender, when the window is restricted
  if (playing && (win.gender === "male" || win.gender === "female")) {
    const g = normaliseGender(facts.gender);
    if (!g) warnings.push({ code: "GENDER_UNKNOWN", message: `${label} is a ${win.gender} team and no gender is recorded` });
    else if (g !== win.gender) blocks.push({ code: "GENDER", message: `${label} is a ${win.gender} team` });
  }

  // Financial membership
  if (win.requiresFinancialMembership && facts.financial === false) {
    blocks.push({ code: "FINANCIAL", message: "No current financial membership for this season" });
  }

  // Discipline
  if (facts.banned) blocks.push({ code: "BANNED", message: "This member is banned" });
  if (facts.suspended) blocks.push({ code: "SUSPENDED", message: "This member is currently suspended" });

  // Blue card: roles other than player need one, and the person who approves must be able to see it
  let blueCard: BlueCardStatus | undefined;
  const positional = win.category === "club-position" || win.category === "assoc-position";
  if (positional && facts.member) {
    const member = { ...facts.member, roles: [...(((facts.member.roles as unknown[]) ?? [])), win.positionRole ?? "position"] };
    if (requiresBlueCard(member)) {
      blueCard = blueCardStatus((facts.member as { blueCard?: Record<string, unknown> }).blueCard);
      if (!blueCard.ok) {
        const issue = { code: "BLUE_CARD" as const, message: `Blue card: ${blueCard.label}` };
        (stage === "decide" ? blocks : warnings).push(issue);
      }
    }
  }

  // Accreditation and safety requirements the window states. Shown as a warning when nominating (the person can
  // still nominate, and may ask for an exemption); the decider cannot accept without them unless exempted.
  if (positional && (win.requiredAccreditation || win.requiredSafety?.length)) {
    const creds = facts.credentials ?? [];
    const now = facts.now ?? new Date();
    const push = (issue: Issue) => (stage === "decide" ? blocks : warnings).push(issue);
    if (win.requiredAccreditation && !facts.accreditationExempt && !meetsLevel(creds, "coach", facts.accreditationMinRank ?? win.requiredAccreditation.minRank, now)) {
      push({ code: "ACCREDITATION", message: `Needs coach accreditation ${win.requiredAccreditation.label} or above, verified and in date` });
    }
    for (const key of win.requiredSafety ?? []) {
      if (!facts.accreditationExempt && !holdsSafety(creds, key, now)) {
        push({ code: "SAFETY_MISSING", message: `Needs ${SAFETY_SCHEMES.find((x) => x.key === key)?.label ?? key}, verified and in date` });
      }
    }
  }

  if (facts.holdsSameRoleElsewhere) {
    warnings.push({ code: "POSITION_CLASH", message: `Already holds ${win.positionRole ?? "this role"} at another club` });
  }

  return {
    eligible: blocks.length === 0,
    blocks,
    warnings,
    ...(blueCard ? { blueCard } : {}),
    snapshot: {
      ageEligible: !blocks.some((b) => b.code === "AGE" || b.code === "NO_DOB" || b.code === "GENDER"),
      financiallyCleared: !blocks.some((b) => b.code === "FINANCIAL"),
      noConflictOfInterest: true,
      noPositionConflict: !warnings.some((w) => w.code === "POSITION_CLASH"),
    },
  };
}

/**
 * Is this player eligible for an open nomination opportunity (age group + tournament gender)? Used by every
 * list and form that shows "what can this player be nominated for", so they can't disagree with the server.
 */
export function meetsOpportunity(
  player: { dateOfBirth?: string | null; gender?: string | null },
  opp: { season: string | number; eligibilityRange: { minAge: number; maxAge: number | null }; tournamentGender: string },
): boolean {
  if (!player.dateOfBirth) return false;
  const born = new Date(player.dateOfBirth);
  if (Number.isNaN(born.getTime())) return false;
  if (!ageInRange(calcAgeForSeason(player.dateOfBirth, parseInt(String(opp.season), 10)), opp.eligibilityRange)) return false;
  if (opp.tournamentGender === "mixed" || opp.tournamentGender === "open") return true;
  return normaliseGender(player.gender) === opp.tournamentGender;
}
