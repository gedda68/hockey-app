import type { Metadata } from "next";
import AgeCompetitionsPage from "@/components/website/AgeCompetitionsPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Junior competitions" };

export default function JuniorsPage() {
  return <AgeCompetitionsPage category="junior" />;
}
