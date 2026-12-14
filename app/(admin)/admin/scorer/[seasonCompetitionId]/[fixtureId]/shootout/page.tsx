// After-game shootout screen for a league match.
"use client";

import { useParams } from "next/navigation";
import ShootoutScreen from "@/components/admin/scorer/ShootoutScreen";

export default function LeagueShootoutPage() {
  const { seasonCompetitionId, fixtureId } = useParams<{ seasonCompetitionId: string; fixtureId: string }>();
  const base = `/api/admin/season-competitions/${encodeURIComponent(seasonCompetitionId)}/fixtures/${encodeURIComponent(fixtureId)}`;
  return <ShootoutScreen base={base} ctxUrl={`${base}/match-events-context`} eventUrl={`${base}/match-events/event`} backHref={`/admin/scorer/${encodeURIComponent(seasonCompetitionId)}/${encodeURIComponent(fixtureId)}`} backLabel="Back to the match" saveResult />;
}
