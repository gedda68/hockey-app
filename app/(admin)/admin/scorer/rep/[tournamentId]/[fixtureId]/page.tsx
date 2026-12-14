// Live scoring for a rep tournament game (state titles, nationals, carnivals): the same phone scorer screen as league matches,
// plus the game's shootout switch and finishing the game.
"use client";

import { useParams } from "next/navigation";
import ScorerScreen from "@/components/admin/scorer/ScorerScreen";
import RepGameControls from "@/components/admin/scorer/RepGameControls";

export default function RepScorerPage() {
  const { tournamentId, fixtureId } = useParams<{ tournamentId: string; fixtureId: string }>();
  const base = `/api/admin/tournaments/${encodeURIComponent(tournamentId)}/fixtures/${encodeURIComponent(fixtureId)}`;
  return (
    <ScorerScreen
      base={base}
      ctxUrl={`${base}/scorer`}
      eventUrl={`${base}/scorer/event`}
      storeKey={`scorer:rep:${fixtureId}`}
      backHref={`/admin/tournaments/${encodeURIComponent(tournamentId)}/fixtures`}
      backLabel="Tournament games"
      renderExtra={({ ctx, events, score, reload }) => <RepGameControls base={base} ctx={ctx} events={events} score={score} reload={reload} />}
    />
  );
}
