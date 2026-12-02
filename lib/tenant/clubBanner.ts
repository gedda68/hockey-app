// On a club's own portal the club banner (logo, name, menu) is the top bar, so the
// association-style top navbar and its reserved space are not rendered on those pages.

import type { PublicTenantPayload } from "@/lib/tenant/portalHost";

export function clubBannerOwnsTop(
  tenant: Pick<PublicTenantPayload, "kind" | "pathSlug"> | null | undefined,
  pathname: string | null | undefined,
): boolean {
  if (!tenant || tenant.kind !== "club" || !pathname) return false;
  if (pathname === "/") return true;
  const slug = tenant.pathSlug;
  if (!slug) return false;
  const base = `/clubs/${slug}`;
  return pathname === base || pathname.startsWith(`${base}/`);
}
