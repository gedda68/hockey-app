// lib/competitions/standingsBundle.ts
// Cached standings + optional E5 rollups for public and admin APIs (E8).

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import {
  accumulateStandingsRowsFromFixtures,
  finalizeStandingsFromRowMap,
  loadLeagueFixturesForStandings,
  type LadderRules,
} from "./standings";
import { applyPointsAdjustments } from "./pointsAdjustments";
import { enrichRollupsFromRowMap } from "./seasonStatsRollup";
import {
  getStandingsBundleCached,
  type StandingsReadBundle,
} from "./standingsReadCache";

export async function getSeasonCompetitionStandingsReadBundle(input: {
  seasonCompetitionId: string;
  owningAssociationId: string;
  ladderRules: LadderRules | null;
  requiresResultApproval: boolean;
  publishedOnly: boolean;
  includeRollups: boolean;
}): Promise<StandingsReadBundle> {
  const {
    seasonCompetitionId,
    owningAssociationId,
    ladderRules,
    requiresResultApproval,
    publishedOnly,
    includeRollups,
  } = input;

  return getStandingsBundleCached(
    seasonCompetitionId,
    {
      publishedOnly,
      requiresResultApproval,
      ladderRules,
      includeRollups,
    },
    async () => {
      const client = await clientPromise;
      const db = client.db(dbName());
      const fixtures = await loadLeagueFixturesForStandings(
        db,
        seasonCompetitionId,
        publishedOnly,
      );
      const rowMap = accumulateStandingsRowsFromFixtures(
        fixtures,
        ladderRules,
        requiresResultApproval,
      );
      const scDoc = await db
        .collection("season_competitions")
        .findOne({ seasonCompetitionId }, { projection: { pointsAdjustments: 1 } });
      applyPointsAdjustments(rowMap, scDoc?.pointsAdjustments);
      const standings = await finalizeStandingsFromRowMap(db, rowMap, { ladderRules, fixtures: fixtures as Record<string, unknown>[], requiresApproval: requiresResultApproval });
      const rollups = includeRollups
        ? await enrichRollupsFromRowMap({
            db,
            rowMap,
            seasonCompetitionId,
            owningAssociationId,
          })
        : undefined;
      return { standings, rollups };
    },
  );
}
