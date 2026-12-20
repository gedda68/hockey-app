// Staff only: see lib/auth/clubStaffPage.ts
import { requireClubStaffPage } from "@/lib/auth/clubStaffPage";
import type { Metadata } from "next";
import { NO_INDEX } from "@/lib/seo/pageMeta";

// Staff tools are not for search engines.
export const metadata: Metadata = NO_INDEX;

export default async function StaffOnlyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  await requireClubStaffPage(clubId, `/clubs/${clubId}/teams/manage`);
  return <>{children}</>;
}
