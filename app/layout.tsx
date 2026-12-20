// app/layout.tsx
// Root layout with proper padding for fixed header

import JsonLd from "@/components/seo/JsonLd";
import { organizationLd } from "@/lib/seo/structuredData";
import { absolutizeOpenGraphUrl } from "@/lib/seo/absolutizeMediaUrl";
import TrainingBanner from "@/components/training/TrainingBanner";
import { isTrainingMode } from "@/lib/dbName";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import SignInNotice from "@/components/auth/SignInNotice";
import { AuthProvider } from "@/lib/auth/AuthContext";
import { PublicTenantProvider } from "@/lib/contexts/PublicTenantContext";
import { Toaster } from "sonner";
import DialogHost from "@/components/ui/DialogHost";
import ConditionalPublicHeader from "@/components/layout/ConditionalPublicHeader";
import ConditionalBodyPadding from "@/components/layout/ConditionalBodyPadding";
import ConditionalClubBanner from "@/components/layout/ConditionalClubBanner";
import { loadClubBannerData } from "@/lib/public/clubAssociationHome";
import ClubBanner from "@/components/clubs/ClubBanner";
import { loadClubPublicDocumentByUrlKey } from "@/lib/public/loadClubPublicDocument";
import TopNavbarWrapper from "@/components/layout/TopNavbarWrapper";
import { loadPublicTenantFromIncomingHost } from "@/lib/tenant/serverTenant";
import {
  faviconMimeFromUrl,
  resolveTenantFaviconUrl,
} from "@/lib/tenant/resolveTenantFavicon";
import { requestMetadataBase } from "@/lib/tenant/requestMetadataBase";
import ThemeScript from "@/components/theme/ThemeScript";
import WebVitals from "@/components/perf/WebVitals";
import ThemeController from "@/components/theme/ThemeController";

const inter = Inter({ subsets: ["latin"] });
//console.log('MONGO URI:', process.env.MONGODB_URI)


function absolutizeMetadataIcon(href: string | null, base: URL): string | null {
  if (!href) return null;
  if (href.startsWith("http://") || href.startsWith("https://")) return href;
  try {
    const pathPart = href.startsWith("/") ? href : `/${href}`;
    return new URL(pathPart, base).href;
  } catch {
    return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const metadataBase = await requestMetadataBase();
  const tenant = await loadPublicTenantFromIncomingHost();

  if (tenant) {
    const iconUrl = resolveTenantFaviconUrl(tenant);
    const absoluteIcon = absolutizeMetadataIcon(iconUrl, metadataBase);
    const mime = absoluteIcon ? faviconMimeFromUrl(absoluteIcon) : undefined;
    const ogIcon = absoluteIcon ?? undefined;
    return {
      metadataBase,
      title: {
        default: tenant.displayName,
        template: `%s | ${tenant.displayName}`,
      },
      description: `${tenant.displayName} — fixtures, results, and club information.`,
      icons: absoluteIcon
        ? { icon: [{ url: absoluteIcon, ...(mime ? { type: mime } : {}) }] }
        : undefined,
      openGraph: {
        type: "website",
        siteName: tenant.displayName,
        locale: "en_AU",
        ...(ogIcon ? { images: [{ url: ogIcon, alt: tenant.displayName }] } : {}),
      },
      twitter: {
        card: ogIcon ? "summary_large_image" : "summary",
        title: tenant.displayName,
        description: `${tenant.displayName} — fixtures, results, and club information.`,
        ...(ogIcon ? { images: [ogIcon] } : {}),
      },
    };
  }

  const defaultOg = new URL("/icons/BHA-bg.png", metadataBase).href;
  return {
    metadataBase,
    title: {
      default: "Brisbane Hockey Association",
      template: `%s | Brisbane Hockey Association`,
    },
    description: "Brisbane Hockey Association Management System",
    openGraph: {
      type: "website",
      siteName: "Brisbane Hockey Association",
      locale: "en_AU",
      images: [{ url: defaultOg, alt: "Brisbane Hockey Association" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Brisbane Hockey Association",
      description: "Brisbane Hockey Association — fixtures, results, and club information.",
      images: [defaultOg],
    },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const initialTenant = await loadPublicTenantFromIncomingHost();
  const clubDoc =
    initialTenant?.kind === "club" && initialTenant.pathSlug
      ? await loadClubPublicDocumentByUrlKey(initialTenant.pathSlug).catch(() => null)
      : null;
  const clubBanner = clubDoc ? await loadClubBannerData(clubDoc) : null;
  const siteOrigin = initialTenant ? (await requestMetadataBase()).origin : null;

  return (
    // data-theme is pinned to "light" on the server and corrected before first paint by
    // ThemeScript (which may set "dark"), hence suppressHydrationWarning on <html>.
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <ThemeScript />
        {isTrainingMode() && <meta name="robots" content="noindex,nofollow" />}
      </head>
      <body className={inter.className}>
        {initialTenant && siteOrigin && !isTrainingMode() && (
          <JsonLd data={organizationLd({ name: initialTenant.displayName, url: `${siteOrigin}/`, logo: initialTenant.logo ? absolutizeOpenGraphUrl(initialTenant.logo, new URL(siteOrigin)) : null, kind: initialTenant.kind })} />
        )}
        <TrainingBanner />
        <ThemeController />
        <WebVitals />
        <AuthProvider>
          <SignInNotice />
          <PublicTenantProvider initialTenant={initialTenant}>
            {/* Public header — hidden automatically on /admin routes */}
            {clubDoc ? (
              <ConditionalClubBanner>
                <ClubBanner
                  club={clubDoc as React.ComponentProps<typeof ClubBanner>["club"]}
                  routeSlug={
                    String((clubDoc.slug as string | undefined) || "").trim() ||
                    initialTenant!.pathSlug!
                  }
                  home={clubBanner!.home}
                  tickerLines={clubBanner!.tickerLines}
                  nav={clubBanner!.nav}
                  headerImageUrl={clubBanner!.headerImageUrl}
                />
              </ConditionalClubBanner>
            ) : (
              <ConditionalPublicHeader>
                <TopNavbarWrapper />
              </ConditionalPublicHeader>
            )}

            {/* Body content — public pages get top padding for fixed header; admin routes handle their own top spacing */}
            <ConditionalBodyPadding>{children}</ConditionalBodyPadding>
          </PublicTenantProvider>

          <DialogHost />

          {/* Toast Notifications */}
          <Toaster
            position="top-right"
            richColors
            closeButton
            duration={4000}
            toastOptions={{
              classNames: {
                toast: "font-sans rounded-2xl shadow-xl border",
                title: "font-black text-sm",
                description: "font-medium text-xs opacity-80",
                closeButton: "rounded-xl",
              },
            }}
          />
        </AuthProvider>
      </body>
    </html>
  );
}
