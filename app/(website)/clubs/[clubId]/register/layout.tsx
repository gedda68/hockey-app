// The Join page is a form; the club's own text (and extra buttons) for it sit above the form.
import ClubPageExtras from "@/components/clubs/ClubPageExtras";

export default async function RegisterLayout({ children, params }: { children: React.ReactNode; params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  return (
    <>
      <ClubPageExtras clubKey={clubId} pageKey="join" />
      {children}
    </>
  );
}
