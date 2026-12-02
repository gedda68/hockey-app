// On a club's own portal the club banner (logo, name, menu, home icon, theme toggle) is the
// top bar for every public page, so the association-style navbar and its reserved space are
// not rendered there. Admin pages keep their own chrome.

import type { PublicTenantPayload } from "@/lib/tenant/portalHost";

export function clubBannerOwnsTop(
  tenant: Pick<PublicTenantPayload, "kind"> | null | undefined,
  pathname: string | null | undefined,
): boolean {
  if (!tenant || tenant.kind !== "club" || !pathname) return false;
  return !pathname.startsWith("/admin");
}
