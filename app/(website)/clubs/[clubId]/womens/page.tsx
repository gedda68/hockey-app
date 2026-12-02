import ClubGenderTeams from "@/components/clubs/ClubGenderTeams";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  return <ClubGenderTeams clubKey={clubId} side="women" />;
}
