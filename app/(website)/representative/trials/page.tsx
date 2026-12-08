import type { Metadata } from "next";
import PublicPanel from "@/components/website/PublicPanel";
import RepSessionsList from "@/components/website/RepSessionsList";
import { loadRepSessions } from "@/lib/public/repPages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Trial info" };

export default async function TrialsPage() {
  const sessions = await loadRepSessions(["trial"]);
  return (
    <PublicPanel kicker="Representative" title="Trial info" intro="Upcoming representative trials. Only players who have nominated are told the details that matter to them, but dates and places are listed here.">
      <RepSessionsList sessions={sessions} empty="No trials are scheduled right now." />
    </PublicPanel>
  );
}
