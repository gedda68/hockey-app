// app/(website)/layout.tsx
// Website layout - padding is now in root layout. On a club's own portal every public page sits in the club's
// three-column frame (sponsors left, page middle, next games and results right) above the full-width footer.

import Footer from "@/components/layout/Footer";
import AssociationPortalFrame from "@/components/website/associations/AssociationPortalFrame";
import ClubPageFrame from "@/components/clubs/ClubPageFrame";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";
import { loadClubPublicDocumentByUrlKey } from "@/lib/public/loadClubPublicDocument";

function tenantBannerVars(tenant: Awaited<ReturnType<typeof loadPublicTenantFromIncomingHost>>): React.CSSProperties | undefined {
  const ok = (v?: string) => (v && /^#[0-9a-f]{3,8}$/i.test(v) ? v : undefined);
  const from = ok(tenant?.primaryColor), to = ok(tenant?.secondaryColor);
  return from || to ? ({ ...(from ? { "--banner-from": from } : {}), ...(to ? { "--banner-to": to } : {}) } as React.CSSProperties) : undefined;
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

  return (
    <div className="min-h-screen flex flex-col">
      {/* Main content - no padding needed (in root layout) */}
      <main className="flex-grow" style={tenantBannerVars(tenant)}>
        {club ? <ClubPageFrame club={club}>{children}</ClubPageFrame> : tenant?.kind === "association" ? <AssociationPortalFrame tenant={tenant}>{children}</AssociationPortalFrame> : children}
      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
