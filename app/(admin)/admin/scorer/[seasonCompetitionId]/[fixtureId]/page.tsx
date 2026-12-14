// The phone scorer screen for a league match. The screen itself is shared with rep tournament games.
"use client";

import { useParams } from "next/navigation";
import ScorerScreen from "@/components/admin/scorer/ScorerScreen";

export default function ScorerMatchPage() {
  const { seasonCompetitionId, fixtureId } = useParams<{ seasonCompetitionId: string; fixtureId: string }>();
  const base = `/api/admin/season-competitions/${encodeURIComponent(seasonCompetitionId)}/fixtures/${encodeURIComponent(fixtureId)}`;
  return <ScorerScreen base={base} ctxUrl={`${base}/match-events-context`} eventUrl={`${base}/match-events/event`} storeKey={`scorer:${fixtureId}`} backHref="/admin/scorer" suggestions />;
}
