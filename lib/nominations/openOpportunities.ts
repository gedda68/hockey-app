// Currently-open representative nomination periods, joined to their tournament.
// Shared by the admin "available" endpoint and the member nomination options.

import type { Db } from "mongodb";
import { visiblePeriodsFilter, type Viewer } from "@/lib/nominations/periodScope";
import { rangeWithBand } from "@/types/nominations";
import type { OpenOpportunity, TournamentGender } from "@/types/tournaments";

/**
 * The fee a nominated player pays. Association tournaments carry their own fee; a club-hosted tournament has none
 * of its own and inherits the fee of the association's tournament for the same season and age group.
 */
export async function nominationFeeFor(db: Db, tournament: { hostType?: string; nominationFee?: number; season?: string; ageGroup?: string; brandingAssociationId?: string; gender?: string } | null): Promise<number> {
  if (!tournament) return 0;
  if (tournament.hostType !== "club") return tournament.nominationFee ?? 0;
  const assoc = await db.collection("rep_tournaments").findOne({
    hostType: "association", season: tournament.season, ageGroup: tournament.ageGroup,
    ...(tournament.brandingAssociationId ? { hostId: tournament.brandingAssociationId } : {}),
    ...(tournament.gender ? { gender: tournament.gender } : {}),
  });
  return (assoc?.nominationFee as number | undefined) ?? 0;
}

export async function loadOpenOpportunities(db: Db, season: string, viewer?: Viewer, now = new Date()): Promise<OpenOpportunity[]> {
  const today = now.toISOString().split("T")[0];
  const periods = await db
    .collection("rep_nomination_periods")
    .find({ startDate: { $lte: today }, endDate: { $gte: today }, ...(season ? { season } : {}), ...(viewer ? await visiblePeriodsFilter(db, viewer) : {}) })
    .toArray();

  const out: OpenOpportunity[] = [];
  for (const period of periods) {
    const end = new Date(period.endDate + "T00:00:00");
    const t0 = new Date(today + "T00:00:00");
    const daysRemaining = Math.max(0, Math.round((end.getTime() - t0.getTime()) / 86_400_000));
    // The tournament this period belongs to: the one it is linked to, else the owner's for that season and age group.
    const tournament = (period.linkedTournamentId ? await db.collection("rep_tournaments").findOne({ tournamentId: period.linkedTournamentId }) : null)
      ?? await db.collection("rep_tournaments").findOne({ season: period.season, ageGroup: period.ageGroup, ...(period.ownerId ? { hostId: period.ownerId } : {}) });
    out.push({
      ageGroup: period.ageGroup,
      season: period.season,
      tournamentId: tournament?.tournamentId ?? period.linkedTournamentId ?? "",
      tournamentTitle: tournament?.title ?? "TBA",
      tournamentGender: (tournament?.gender as TournamentGender) ?? "mixed",
      tournamentLocation: tournament?.location ?? "",
      tournamentStartDate: tournament?.startDate ?? "",
      tournamentEndDate: tournament?.endDate ?? "",
      nominationPeriodStart: period.startDate,
      nominationPeriodEnd: period.endDate,
      daysRemaining,
      nominationFee: await nominationFeeFor(db, tournament as never),
      eligibilityRange: rangeWithBand(period.ageGroup, tournament as { minAge?: number | null; maxAge?: number | null } | null) ?? {
        minAge: 0, maxAge: null, divisionType: "opens", description: period.ageGroup,
      },
    });
  }
  out.sort((a, b) => a.daysRemaining - b.daysRemaining);
  return out;
}
