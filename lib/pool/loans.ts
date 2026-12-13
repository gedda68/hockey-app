// lib/pool/loans.ts — a player on loan from the pool, seen from the asking association's nominations and rep teams.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Loan { poolId: string; associationId: string; associationName?: string; fromAssociationId?: string; fromAssociationName?: string; ageGroup: string; tournamentId?: string; tournamentName?: string; seasonYear: string }

/** The player's agreed loans for this season (the ones recorded on their record once everything is agreed and any fee is paid). */
export function currentLoans(member: Doc | null | undefined, seasonYear: string): Loan[] {
  return ((member?.repLoans ?? []) as Loan[]).filter((l) => l && String(l.seasonYear) === String(seasonYear));
}

/** The loan that lets this player take part in a nomination window of the association that asked for them, if there is one. */
export function loanForWindow(member: Doc | null | undefined, win: { scopeType?: string; scopeId?: string; ageGroup?: string; seasonYear?: string; linkedTournamentId?: string }): Loan | null {
  if (win.scopeType !== "association" || !win.scopeId) return null;
  return currentLoans(member, String(win.seasonYear ?? "")).find((l) => l.associationId === win.scopeId && l.ageGroup === win.ageGroup && (!win.linkedTournamentId || !l.tournamentId || l.tournamentId === win.linkedTournamentId)) ?? null;
}

/** Nomination-period filters that let a loaned player see the asking association's periods for the age group they were loaned for. */
export function loanPeriodFilters(loans: Loan[]): Doc[] {
  return loans.map((l) => ({ ownerId: l.associationId, ageGroup: l.ageGroup, season: l.seasonYear }));
}
