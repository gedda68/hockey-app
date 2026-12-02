// Staff only: see lib/auth/clubStaffPage.ts
import { requireClubStaffPage } from "@/lib/auth/clubStaffPage";

export default async function StaffOnlyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  await requireClubStaffPage(clubId, `/clubs/${clubId}/teams/manage`);
  return <>{children}</>;
}
