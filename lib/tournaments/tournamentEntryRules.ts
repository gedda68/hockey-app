// D2 — Entry rules: eligibility, deadlines, max teams, entry fee (cents).

import type { Db } from "mongodb";
import type { TournamentEntryRules } from "@/types/tournaments";
import { TournamentEntryRulesSchema } from "@/lib/db/schemas/repTournament.schema";

export type RepTournamentDoc = {
  tournamentId: string;
  hostType?: string | null;
  hostId?: string | null;
  brandingAssociationId?: string | null;
  entryRules?: Partial<TournamentEntryRules> | null;
};

export const DEFAULT_TOURNAMENT_ENTRY_RULES: TournamentEntryRules = {
  entryEligibility: "branding_association_clubs",
  allowedClubIds: [],
  maxTeams: null,
  entryOpensAt: null,
  entryClosesAt: null,
  withdrawalDeadline: null,
  entryFeeCents: null,
  forfeitGoalsConceded: 5,
  lateWithdrawalDays: 7,
  lateWithdrawalFineCents: 0,
  participatingAssociationIds: [],
  minTeamsPerAssociation: 1,
  playersDueDaysBefore: 4,
  allowPlayerChanges: true,
  social: false,
  playersRequired: 11,
  minPlayersToPlay: 7,
  enforceFullComplement: true,
  fineIssuerAssociationId: "",
};

/** Calendar YYYY-MM-DD from ISO or date string. */
export function calendarDateKey(iso: string): string {
  return iso.trim().slice(0, 10);
}

export function todayCalendarKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/** True if `day` is strictly after `deadlineDay` (withdrawal no longer allowed). */
export function isPastInclusiveDeadline(deadline: string | null | undefined): boolean {
  if (!deadline?.trim()) return false;
  return todayCalendarKey() > calendarDateKey(deadline);
}

/** True if entry window is not yet open. */
export function isBeforeEntryOpens(opensAt: string | null | undefined): boolean {
  if (!opensAt?.trim()) return false;
  return todayCalendarKey() < calendarDateKey(opensAt);
}

/** True if entry window has closed (after closesAt day). */
export function isAfterEntryCloses(closesAt: string | null | undefined): boolean {
  if (!closesAt?.trim()) return false;
  return todayCalendarKey() > calendarDateKey(closesAt);
}

export function mergeEntryRules(
  existing: Partial<TournamentEntryRules> | null | undefined,
  patch: Partial<TournamentEntryRules> | undefined,
): TournamentEntryRules {
  const raw = {
    ...DEFAULT_TOURNAMENT_ENTRY_RULES,
    ...(existing ?? {}),
    ...(patch ?? {}),
  };
  const parsed = TournamentEntryRulesSchema.parse(raw);
  return {
    entryEligibility: parsed.entryEligibility,
    allowedClubIds: parsed.allowedClubIds ?? [],
    maxTeams: parsed.maxTeams ?? null,
    entryOpensAt: parsed.entryOpensAt ?? null,
    entryClosesAt: parsed.entryClosesAt ?? null,
    withdrawalDeadline: parsed.withdrawalDeadline ?? null,
    entryFeeCents: parsed.entryFeeCents ?? null,
    forfeitGoalsConceded: parsed.forfeitGoalsConceded ?? DEFAULT_TOURNAMENT_ENTRY_RULES.forfeitGoalsConceded,
    lateWithdrawalDays: parsed.lateWithdrawalDays ?? DEFAULT_TOURNAMENT_ENTRY_RULES.lateWithdrawalDays,
    lateWithdrawalFineCents: parsed.lateWithdrawalFineCents ?? 0,
    participatingAssociationIds: parsed.participatingAssociationIds ?? [],
    minTeamsPerAssociation: parsed.minTeamsPerAssociation ?? DEFAULT_TOURNAMENT_ENTRY_RULES.minTeamsPerAssociation,
    playersDueDaysBefore: parsed.playersDueDaysBefore ?? DEFAULT_TOURNAMENT_ENTRY_RULES.playersDueDaysBefore,
    allowPlayerChanges: parsed.allowPlayerChanges ?? true,
    social: parsed.social ?? false,
    playersRequired: parsed.playersRequired ?? DEFAULT_TOURNAMENT_ENTRY_RULES.playersRequired,
    minPlayersToPlay: Math.min(parsed.minPlayersToPlay ?? DEFAULT_TOURNAMENT_ENTRY_RULES.minPlayersToPlay, parsed.playersRequired ?? DEFAULT_TOURNAMENT_ENTRY_RULES.playersRequired),
    enforceFullComplement: parsed.enforceFullComplement ?? true,
    fineIssuerAssociationId: parsed.fineIssuerAssociationId ?? "",
  };
}

export function effectiveEntryRules(tournament: RepTournamentDoc): TournamentEntryRules {
  return mergeEntryRules(tournament.entryRules ?? undefined, undefined);
}

export async function countTournamentTeamEntries(
  db: Db,
  tournamentId: string,
): Promise<number> {
  return db.collection("team_tournament_entries").countDocuments({
    tournamentId,
    status: { $nin: ["withdrawn"] },
  });
}

type ClubDoc = { id?: string; parentAssociationId?: string };

/**
 * Whether a club may register a team for this tournament under D2 rules.
 */
export function evaluateClubEntryEligibility(
  tournament: RepTournamentDoc,
  club: ClubDoc | null,
  rules: TournamentEntryRules,
): { ok: true } | { ok: false; code: string; message: string } {
  if (!club?.id) {
    return { ok: false, code: "club_not_found", message: "Club not found for team." };
  }

  const clubId = club.id;
  const parentAssoc = club.parentAssociationId?.trim() ?? "";

  switch (rules.entryEligibility) {
    case "explicit_clubs": {
      const allowed = rules.allowedClubIds ?? [];
      if (allowed.length === 0) {
        return {
          ok: false,
          code: "explicit_clubs_empty",
          message:
            "Tournament entry is restricted to an explicit club list, but no clubs are configured.",
        };
      }
      if (!allowed.includes(clubId)) {
        return {
          ok: false,
          code: "club_not_allowed",
          message: "This club is not on the tournament's allowed entry list.",
        };
      }
      return { ok: true };
    }
    case "host_club_only": {
      if (tournament.hostType !== "club" || !tournament.hostId?.trim()) {
        return {
          ok: false,
          code: "invalid_host_mode",
          message: "host_club_only requires a club-hosted tournament.",
        };
      }
      if (clubId !== tournament.hostId.trim()) {
        return {
          ok: false,
          code: "wrong_host_club",
          message: "Only the host club may enter teams for this tournament.",
        };
      }
      return { ok: true };
    }
    case "host_association_clubs": {
      if (tournament.hostType !== "association" || !tournament.hostId?.trim()) {
        return {
          ok: false,
          code: "invalid_host_mode",
          message: "host_association_clubs requires an association-hosted tournament.",
        };
      }
      if (parentAssoc !== tournament.hostId.trim()) {
        return {
          ok: false,
          code: "club_not_under_host_association",
          message: "Only clubs under the host association may enter this tournament.",
        };
      }
      return { ok: true };
    }
    case "branding_association_clubs": {
      const bid = tournament.brandingAssociationId?.trim();
      if (!bid) {
        return { ok: true };
      }
      if (parentAssoc !== bid) {
        return {
          ok: false,
          code: "club_not_under_branding_association",
          message:
            "Only clubs under the tournament's branding association may enter this tournament.",
        };
      }
      return { ok: true };
    }
    default: {
      /* Unknown / legacy DB value — fall back to branding association rule. */
      const bid = tournament.brandingAssociationId?.trim();
      if (!bid) {
        return { ok: true };
      }
      if (parentAssoc !== bid) {
        return {
          ok: false,
          code: "club_not_under_branding_association",
          message:
            "Only clubs under the tournament's branding association may enter this tournament.",
        };
      }
      return { ok: true };
    }
  }
}

export type NewEntryValidation = {
  ok: true;
  rules: TournamentEntryRules;
} | { ok: false; status: number; code: string; message: string };

/**
 * Full validation for creating a team tournament entry (POST).
 */
export async function validateNewTeamTournamentEntry(
  db: Db,
  tournament: RepTournamentDoc,
  club: ClubDoc | null,
): Promise<NewEntryValidation> {
  const rules = effectiveEntryRules(tournament);

  if (isBeforeEntryOpens(rules.entryOpensAt)) {
    return {
      ok: false,
      status: 403,
      code: "entry_not_open",
      message: "Team entries are not open yet for this tournament.",
    };
  }
  if (isAfterEntryCloses(rules.entryClosesAt)) {
    return {
      ok: false,
      status: 403,
      code: "entry_closed",
      message: "The entry deadline for this tournament has passed.",
    };
  }

  const elig = evaluateClubEntryEligibility(tournament, club, rules);
  if (!elig.ok) {
    return { ok: false, status: 403, code: elig.code, message: elig.message };
  }

  if (rules.maxTeams != null && rules.maxTeams > 0) {
    const n = await countTournamentTeamEntries(db, tournament.tournamentId);
    if (n >= rules.maxTeams) {
      return {
        ok: false,
        status: 409,
        code: "max_teams_reached",
        message: `This tournament has reached the maximum of ${rules.maxTeams} teams.`,
      };
    }
  }

  return { ok: true, rules };
}

// ── Late withdrawal, player lists and player changes ─────────────────────────

const DAY_MS = 86400000;
const dayNumber = (key: string) => Math.floor(Date.parse(`${calendarDateKey(key)}T00:00:00Z`) / DAY_MS);

/** Whole days from `today` to the tournament's first day (negative once it has started). */
export function daysUntilStart(startDate: string, today: string = todayCalendarKey()): number {
  return dayNumber(startDate) - dayNumber(today);
}

/** A team withdrawn within `lateWithdrawalDays` of the start (and before it has begun) is fined, when a fine is set. */
export function lateWithdrawalFineCents(rules: Pick<TournamentEntryRules, "lateWithdrawalDays" | "lateWithdrawalFineCents"> & { social?: boolean }, startDate: string, today?: string): number {
  if (rules.social) return 0; // social tournaments do not fine
  if (!(rules.lateWithdrawalDays > 0) || !(rules.lateWithdrawalFineCents > 0)) return 0;
  const d = daysUntilStart(startDate, today);
  return d <= rules.lateWithdrawalDays ? rules.lateWithdrawalFineCents : 0;
}

/** The first day the list of players must be known by (start minus `playersDueDaysBefore`). */
export function playersDueDate(startDate: string, daysBefore: number): string {
  return new Date((dayNumber(startDate) - daysBefore) * DAY_MS).toISOString().slice(0, 10);
}

export type PlayerChangeVerdict = { ok: true; needsReason: boolean } | { ok: false; error: string };

/**
 * Players can be named or changed freely until the due date; after it, up to the start, only for a stated reason.
 * Once the tournament has started (or if changes are switched off after the due date) they are closed.
 */
export function playerChangeVerdict(rules: Pick<TournamentEntryRules, "playersDueDaysBefore" | "allowPlayerChanges"> & { social?: boolean }, startDate: string, today: string = todayCalendarKey()): PlayerChangeVerdict {
  if (daysUntilStart(startDate, today) < 0) return { ok: false, error: "The tournament has started, so players can no longer be changed." };
  if (rules.social) return { ok: true, needsReason: false }; // social: change freely until the start
  const afterDue = today > playersDueDate(startDate, rules.playersDueDaysBefore);
  if (!afterDue) return { ok: true, needsReason: false };
  if (!rules.allowPlayerChanges) return { ok: false, error: "The player list is now locked." };
  return { ok: true, needsReason: true };
}

/** Where the player count stands for a team. Not short before the list is due, or in a social tournament. */
export function squadShort(rules: Pick<TournamentEntryRules, "playersRequired" | "social">, players: number): number {
  return rules.social ? 0 : Math.max(0, rules.playersRequired - players);
}

/** The association that invoices fines: the one named in setup (the parent body), else the branding association, else the host. */
export function fineIssuer(tournament: { brandingAssociationId?: string | null; hostId?: string | null; hostType?: string | null }, rules: Pick<TournamentEntryRules, "fineIssuerAssociationId">): string {
  return rules.fineIssuerAssociationId.trim() || String(tournament.brandingAssociationId ?? (tournament.hostType === "association" ? tournament.hostId : "") ?? "");
}

/**
 * Whether a team forfeits for lack of players. Before the tournament starts the full squad is only asked for; once it is
 * under way the official minimum applies (7 for field hockey, 4 for indoor). A social tournament never forfeits for this.
 */
export function forfeitsForSquad(rules: Pick<TournamentEntryRules, "minPlayersToPlay" | "enforceFullComplement" | "social">, startDate: string, players: number, today: string = todayCalendarKey()): boolean {
  if (rules.social || !rules.enforceFullComplement) return false;
  if (daysUntilStart(startDate, today) > 0) return false; // not started yet
  return players < rules.minPlayersToPlay;
}
