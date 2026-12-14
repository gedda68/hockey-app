// After-game shootout screen for a rep tournament game.
"use client";

import { useParams } from "next/navigation";
import ShootoutScreen from "@/components/admin/scorer/ShootoutScreen";

export default function RepShootoutPage() {
  const { tournamentId, fixtureId } = useParams<{ tournamentId: string; fixtureId: string }>();
  const base = `/api/admin/tournaments/${encodeURIComponent(tournamentId)}/fixtures/${encodeURIComponent(fixtureId)}`;
  return <ShootoutScreen base={base} ctxUrl={`${base}/scorer`} eventUrl={`${base}/scorer/event`} backHref={`/admin/scorer/rep/${encodeURIComponent(tournamentId)}/${encodeURIComponent(fixtureId)}`} backLabel="Back to the game" />;
}
