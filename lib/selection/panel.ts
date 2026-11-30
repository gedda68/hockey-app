// lib/selection/panel.ts
// Selection panel rules: membership, chair, quorum, scores, and when a squad may be finalised. Pure.

export interface PanelMember { memberId: string; name?: string; role: "chair" | "member" }
export interface ScoreRow { nominationId: string; panelMemberId: string; score: number }
export interface SquadPick { nominationId: string; order: number; isShadow?: boolean; isReserve?: boolean }

export const MIN_PANEL = 3;
export const SCORE_MIN = 1;
export const SCORE_MAX = 10;

export function validatePanel(members: PanelMember[], quorum: number): string[] {
  const p: string[] = [];
  const ids = members.map((m) => m.memberId);
  if (members.length < MIN_PANEL) p.push(`A panel needs at least ${MIN_PANEL} members`);
  if (new Set(ids).size !== ids.length) p.push("A member is listed twice");
  if (members.filter((m) => m.role === "chair").length !== 1) p.push("Choose exactly one chair");
  if (!Number.isInteger(quorum) || quorum < 2 || quorum > members.length) p.push(`Quorum must be between 2 and ${members.length}`);
  return p;
}

export const validScore = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= SCORE_MIN && n <= SCORE_MAX;

export interface NomineeSummary { nominationId: string; scorers: number; average: number | null; quorumMet: boolean }

/** Averages count only scores from panel members who have no conflict with that nominee. */
export function summarise(nominationIds: string[], scores: ScoreRow[], conflicts: Set<string>, quorum: number): NomineeSummary[] {
  return nominationIds.map((nominationId) => {
    const valid = scores.filter((s) => s.nominationId === nominationId && !conflicts.has(`${s.panelMemberId}:${nominationId}`));
    const average = valid.length ? Math.round((valid.reduce((a, s) => a + s.score, 0) / valid.length) * 100) / 100 : null;
    return { nominationId, scorers: valid.length, average, quorumMet: valid.length >= quorum };
  });
}

/** Problems that stop the chair finalising this squad. */
export function squadProblems(squad: SquadPick[], summaries: NomineeSummary[], acceptedIds: Set<string>): string[] {
  const p: string[] = [];
  if (!squad.length) return ["Pick at least one player"];
  const ids = squad.map((s) => s.nominationId);
  if (new Set(ids).size !== ids.length) p.push("A nomination is listed twice");
  for (const s of squad) {
    if (!acceptedIds.has(s.nominationId)) p.push(`Nomination ${s.nominationId} is not accepted`);
    const sum = summaries.find((x) => x.nominationId === s.nominationId);
    if (!sum?.quorumMet) p.push(`Nomination ${s.nominationId} has not been scored by a quorum of the panel`);
  }
  return p;
}

/** Ratification is a separate step by someone other than the chair who finalised. */
export function mayRatify(userId: string, memberId: string | undefined, finalisedBy: string | undefined, chair: PanelMember | undefined): boolean {
  if (userId === finalisedBy) return false;
  if (chair && (chair.memberId === userId || chair.memberId === memberId)) return false;
  return true;
}
