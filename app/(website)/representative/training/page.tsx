import type { Metadata } from "next";
import PublicPanel from "@/components/website/PublicPanel";
import RepSessionsList from "@/components/website/RepSessionsList";
import { loadRepSessions } from "@/lib/public/repPages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Representative training" };

export default async function TrainingPage() {
  const sessions = await loadRepSessions(["training", "camp"]);
  return (
    <PublicPanel kicker="Representative" title="Training" intro="Upcoming representative training sessions and camps.">
      <RepSessionsList sessions={sessions} empty="No training sessions or camps are scheduled right now." />
    </PublicPanel>
  );
}
