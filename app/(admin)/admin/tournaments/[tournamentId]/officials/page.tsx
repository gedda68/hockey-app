"use client";
// Tournament officials: which roles the tournament needs, what each association must supply, and the daily fee paid to everyone engaged.

import { use } from "react";
import PageHeader from "@/components/admin/PageHeader";
import BackLink from "@/components/ui/BackLink";
import TechnicalPositionsPanel from "@/components/admin/associations/TechnicalPositionsPanel";
import SupplyObligationsPanel from "@/components/admin/associations/SupplyObligationsPanel";
import OfficialPayPanel from "@/components/admin/associations/OfficialPayPanel";

export default function TournamentOfficialsPage({ params }: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = use(params);
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <BackLink href="/admin/tournaments">Tournaments</BackLink>
      <PageHeader eyebrow="Tournaments" title="Tournament officials" subtitle="Umpires and technical officials appointed to the tournament, what each association supplies, and their daily fee." />
      <TechnicalPositionsPanel seasonCompetitionId={tournamentId} />
      <SupplyObligationsPanel seasonCompetitionId={tournamentId} />
      <OfficialPayPanel seasonCompetitionId={tournamentId} />
    </div>
  );
}
