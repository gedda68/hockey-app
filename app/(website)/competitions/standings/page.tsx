import React from "react";
import StandingsTableFull from "../../../../components/standings/StandingsTableFull";
import CompetitionPicker from "../../../../components/shared/CompetitionPicker";
import { buildCompetitionPicker } from "../../../../lib/competitions/competitionPickerOptions";

import {
  getLiveStandingsDivision,
  listPublicSeasonCompetitions,
} from "../../../../lib/data/liveStandings";

import PageBanner from "@/components/clubs/PageBanner";
import ShareButton from "@/components/shared/ShareButton";
import Link from "next/link";
export const dynamic = "force-dynamic";

export default async function StandingsPage({
  searchParams,
}: {
  searchParams: {
    seasonCompetitionId?: string;
  };
}) {
  const params = await searchParams;
  const seasonCompetitions = await listPublicSeasonCompetitions();
  const selectedId =
    params.seasonCompetitionId ||
    seasonCompetitions[0]?.seasonCompetitionId ||
    "";

  const selectedMeta = seasonCompetitions.find(
    (s) => s.seasonCompetitionId === selectedId,
  );
  const currentYear = selectedMeta?.season || seasonCompetitions[0]?.season || "—";

  const finalDivision = selectedId
    ? await getLiveStandingsDivision(selectedId)
    : null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 md:px-8 lg:px-12 w-full ">
      <PageBanner className="mb-8" title="League Standings" back={{ href: "/competitions", label: "Back to Competitions" }} />

      {selectedId && (
        <div className="mb-6 flex flex-wrap gap-2">
          <ShareButton title={`${selectedMeta?.competitionName ?? "League"} ${currentYear} ladder`} text={`${selectedMeta?.competitionName ?? "League"} ${currentYear} ladder`} />
          <Link href={`/competitions/print/${encodeURIComponent(selectedId)}?view=ladder`} className="inline-flex items-center rounded-full bg-white/20 px-5 py-2.5 text-sm font-black text-white backdrop-blur-sm transition-colors hover:bg-white/30">Print ladder</Link>
        </div>
      )}

      <div className="flex flex-col mb-10 border-b-4 border-[var(--brand-ink,#06054e)] pb-6">

        {/* Competition picker */}
        <CompetitionPicker
          selectedId={selectedId}
          seasons={buildCompetitionPicker(
            seasonCompetitions.map((sc) => ({
              ...sc,
              href: `/competitions/standings?seasonCompetitionId=${encodeURIComponent(sc.seasonCompetitionId)}`,
            })),
          )}
        />
      </div>

      {/* Standings Table */}
      <div className="max-w-5xl mx-auto pb-16">
        {finalDivision ? (
          <StandingsTableFull
            division={finalDivision}
            currentYear={currentYear}
          />
        ) : (
          <div className="bg-white rounded-3xl p-20 text-center">
            <p className="text-slate-400 font-black uppercase italic tracking-widest">
              No standings available for {currentYear}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
