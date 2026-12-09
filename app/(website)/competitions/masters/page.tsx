import type { Metadata } from "next";
import AgeCompetitionsPage from "@/components/website/AgeCompetitionsPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Masters competitions" };

export default function MastersPage() {
  return <AgeCompetitionsPage category="masters" />;
}
