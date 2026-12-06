// The Join page: the club's standard page banner (with any extra buttons the club added) around the registration form.
import MenuPageFrame from "@/components/clubs/MenuPageFrame";

export default async function RegisterLayout({ children, params }: { children: React.ReactNode; params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <MenuPageFrame clubKey={clubId} pageKey="join" title="Join {club}" subtitle="Membership registration">
        {children}
      </MenuPageFrame>
    </div>
  );
}
