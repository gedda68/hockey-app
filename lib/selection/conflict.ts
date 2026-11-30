// lib/selection/conflict.ts
// Conflict of interest: nobody scores or decides on their own child, relative, household member or (for panel
// work) club-mate. Pure; the facts are loaded by loadConflictFacts.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Person {
  memberId: string;
  clubId?: string;
  familyId?: string;
  /** memberIds this person lists as related (any relationship). */
  relatedIds: string[];
  /** memberIds who are this person's parents or guardians. */
  guardianIds: string[];
}

export interface ConflictOptions {
  /** Panel work also excludes people from the same club. Deciding a club's own nominations does not. */
  clubMates: boolean;
  /** Declared by the panel member themself. */
  declared?: boolean;
}

export function conflictReasons(judge: Person, nominee: Person, opts: ConflictOptions): string[] {
  const out: string[] = [];
  if (judge.memberId === nominee.memberId) out.push("this is you");
  if (nominee.guardianIds.includes(judge.memberId)) out.push("your child");
  if (judge.guardianIds.includes(nominee.memberId)) out.push("your parent or guardian");
  if (nominee.relatedIds.includes(judge.memberId) || judge.relatedIds.includes(nominee.memberId)) out.push("a listed relative");
  if (judge.familyId && judge.familyId === nominee.familyId) out.push("same household");
  if (opts.clubMates && judge.clubId && judge.clubId === nominee.clubId) out.push("same club");
  if (opts.declared) out.push("you declared a conflict");
  return [...new Set(out)];
}

export function personFrom(member: Doc | null | undefined, guardianIds: string[]): Person | null {
  if (!member?.memberId) return null;
  const related = Array.isArray(member.personalInfo?.relatedMembers) ? member.personalInfo.relatedMembers : [];
  return {
    memberId: String(member.memberId),
    clubId: String(member.membership?.clubId ?? member.clubId ?? "") || undefined,
    familyId: String(member.family?.familyId ?? "") || undefined,
    relatedIds: related.map((r: Doc) => String(r?.memberId ?? "")).filter(Boolean),
    guardianIds,
  };
}
