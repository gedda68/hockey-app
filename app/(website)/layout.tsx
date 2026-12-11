// app/(website)/layout.tsx
// Website layout - padding is now in root layout. On a club's own portal every public page sits in the club's
// three-column frame (sponsors left, page middle, next games and results right) above the full-width footer.

import SiteTracker from "@/components/website/SiteTracker";
import IdleNotice from "@/components/website/IdleNotice";
import Footer from "@/components/layout/Footer";
import ClubFooterBar from "@/components/layout/ClubFooterBar";
import AssociationPortalFrame from "@/components/website/associations/AssociationPortalFrame";
import ClubPageFrame from "@/components/clubs/ClubPageFrame";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";
import { loadClubGoverningBodies } from "@/lib/public/portalFrame";
import { portalPalette } from "@/lib/brand/portalPalette";
import { loadClubPublicDocumentByUrlKey } from "@/lib/public/loadClubPublicDocument";

function tenantBannerVars(tenant: Awaited<ReturnType<typeof loadPublicTenantFromIncomingHost>>): React.CSSProperties | undefined {
  const ok = (v?: string) => (v && /^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined);
  const from = ok(tenant?.primaryColor), to = ok(tenant?.secondaryColor);
  const banner = from || to ? { ...(from ? { "--banner-from": from } : {}), ...(to ? { "--banner-to": to } : {}) } : {};
  // The association's (or club's) own colours, for every portal component to draw with.
  const brand = tenant ? portalPalette(tenant) : {};
  const all = { ...banner, ...brand };
  return Object.keys(all).length ? (all as React.CSSProperties) : undefined;
}

export default async function WebsiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const tenant = await loadPublicTenantFromIncomingHost();
  const clubDoc =
    tenant?.kind === "club" && tenant.pathSlug
      ? await loadClubPublicDocumentByUrlKey(tenant.pathSlug).catch(() => null)
      : null;
  const club = clubDoc
    ? {
        id: clubDoc.id ? String(clubDoc.id) : undefined,
        slug: String(clubDoc.slug ?? "").trim() || tenant!.pathSlug!,
      }
    : null;

  const governing = tenant?.kind === "club" ? await loadClubGoverningBodies(tenant.id).catch(() => []) : [];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Main content - no padding needed (in root layout) */}
      <main className="flex-grow" style={tenantBannerVars(tenant)}>
        {club ? <ClubPageFrame club={club}>{children}</ClubPageFrame> : tenant?.kind === "association" ? <AssociationPortalFrame tenant={tenant}>{children}</AssociationPortalFrame> : children}
      </main>

      <SiteTracker />
      <IdleNotice />

      {/* Footer: an association portal has its own single footer inside the frame; a club gets one slim line */}
      {tenant?.kind === "association" ? null : tenant?.kind === "club" ? <ClubFooterBar governing={governing} /> : <Footer />}
    </div>
  );
}
