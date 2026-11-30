// lib/officiating/suitability.ts
// Is this official suitable for this slot? One function for the assignment screen and API.
// Pure: facts in, verdict out. Conflicts and availability are judged by umpireCoiAndAvailability; this covers
// credentials (level, expiry) and the blue card.

import { requiresBlueCard, blueCardStatus } from "@/lib/members/blueCard";
import { highestRank, isCurrent, type CredentialLike, type Ladder } from "@/lib/credentials/rules";

export interface RequirementRule {
  seasonCompetitionId?: string;
  matchLevel?: string;
  /** e.g. "umpire" or "technical"; empty = every slot type */
  umpireGroup?: string;
  minLevelKey: string;
}

export interface SlotContext { seasonCompetitionId?: string; matchLevel?: string; umpireType: string }

export const OVERRIDE_MIN_REASON = 15;

/** "Technical Official" / "Scorer" slots are a different group from umpires. */
export function groupOf(umpireType: string): string {
  return /technical|scor|timer|shot|table|tm\b/i.test(umpireType) ? "technical" : "umpire";
}

/** The most specific matching rule wins: division + match level, then division, then match level, then the default. */
export function resolveRequirement(rules: RequirementRule[], ctx: SlotContext, ladder: Ladder): { minRank: number; rule?: RequirementRule } {
  const group = groupOf(ctx.umpireType);
  const applies = rules.filter((r) => (!r.umpireGroup || r.umpireGroup === group)
    && (!r.seasonCompetitionId || r.seasonCompetitionId === ctx.seasonCompetitionId)
    && (!r.matchLevel || r.matchLevel === ctx.matchLevel));
  const score = (r: RequirementRule) => (r.seasonCompetitionId ? 2 : 0) + (r.matchLevel ? 1 : 0) + (r.umpireGroup ? 0.5 : 0);
  const best = [...applies].sort((a, b) => score(b) - score(a))[0];
  const level = best ? ladder.find((l) => l.key === best.minLevelKey) : undefined;
  return { minRank: level?.rank ?? 0, rule: best };
}

export type SuitabilityCode = "SUSPENDED" | "LEVEL_TOO_LOW" | "CREDENTIAL_EXPIRED" | "NO_VERIFIED_LEVEL" | "BLUE_CARD_MISSING";
export interface SuitabilityIssue { code: SuitabilityCode; severity: "block" | "warn"; message: string }
export type Verdict = "suitable" | "warning" | "blocked";

export interface SuitabilityFacts {
  minRank: number;
  requiredLabel?: string;
  /** The official's credentials of kind "umpire" (any status). */
  credentials: CredentialLike[];
  /** The member document, for the blue card rule. */
  member?: Record<string, unknown> | null;
  /** Only matters for technical officials too; umpires are always non-players. */
  /** A suspension covering officiating is in force on the match day. */
  suspended?: boolean;
  now?: Date;
}

export function evaluateSuitability(f: SuitabilityFacts): { verdict: Verdict; issues: SuitabilityIssue[] } {
  const now = f.now ?? new Date();
  const issues: SuitabilityIssue[] = [];
  const umpireCreds = f.credentials.filter((c) => c.kind === "umpire");

  if (f.suspended) issues.push({ code: "SUSPENDED", severity: "block", message: "Suspended from officiating" });

  if (f.minRank > 0) {
    const held = highestRank(umpireCreds, "umpire", now);
    if (held < f.minRank) {
      const everVerified = umpireCreds.filter((c) => c.status === "verified");
      const expiredHigher = everVerified.some((c) => !isCurrent(c, now) && (c.levelRank ?? 0) >= f.minRank);
      if (expiredHigher) issues.push({ code: "CREDENTIAL_EXPIRED", severity: "block", message: `Their ${f.requiredLabel ?? "required"} credential has expired` });
      else if (everVerified.length === 0) issues.push({ code: "NO_VERIFIED_LEVEL", severity: "warn", message: `No verified level on record (needs ${f.requiredLabel ?? "a level"})` });
      else issues.push({ code: "LEVEL_TOO_LOW", severity: "block", message: `Level too low: needs ${f.requiredLabel ?? `rank ${f.minRank}`}` });
    }
  }

  if (f.member && requiresBlueCard({ ...f.member, roles: [...(((f.member.roles as unknown[]) ?? [])), "umpire"] }, now)) {
    const bc = blueCardStatus((f.member as { blueCard?: Record<string, unknown> }).blueCard, now);
    if (!bc.ok) issues.push({ code: "BLUE_CARD_MISSING", severity: "warn", message: `Blue card: ${bc.label}` });
  }

  const verdict: Verdict = issues.some((i) => i.severity === "block") ? "blocked" : issues.length ? "warning" : "suitable";
  return { verdict, issues };
}

export const overrideReasonOk = (r: unknown) => typeof r === "string" && r.trim().length >= OVERRIDE_MIN_REASON;
