// lib/auth/clubStaffPage.ts
// Club pages under /clubs/[club]/members, players, coaches and team management are for club staff only. Anyone else
// is sent to sign in, or shown "not found" (signed in but not allowed). The data APIs check too; this keeps the pages,
// which read the data directly, from showing names to the public.

import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { userCanAccessClubResource } from "@/lib/auth/resourceAccessDb";
import { canOpenAdminPath } from "@/lib/auth/adminRouteAccess";

export async function requireClubStaffPage(clubId: string, nextPath: string): Promise<void> {
  const session = await getSession();
  if (!session) redirect(`/login?callbackUrl=${encodeURIComponent(nextPath)}`);
  const roles = [session.role, ...(session.scopedRoles ?? []).map((r) => r.role)].filter(Boolean) as string[];
  const mayManage = roles.includes("super-admin") || canOpenAdminPath("/admin/players", roles);
  if (!mayManage || !(await userCanAccessClubResource(session, clubId))) notFound();
}
