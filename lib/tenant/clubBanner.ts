// The club banner (logo, name, menu, home icon, theme toggle) is the top bar of every public
// club page: all pages on a club's own portal, and /clubs/<club>/… on any host. The
// association-style navbar and its reserved space are not rendered there. Admin keeps its chrome.

import type { PublicTenantPayload } from "@/lib/tenant/portalHost";

export function clubBannerOwnsTop(
  tenant: Pick<PublicTenantPayload, "kind"> | null | undefined,
  pathname: string | null | undefined,
): boolean {
  if (!pathname || pathname.startsWith("/admin")) return false;
  if (tenant?.kind === "club") return true;
  return /^\/clubs\/[^/]+/.test(pathname);
}
