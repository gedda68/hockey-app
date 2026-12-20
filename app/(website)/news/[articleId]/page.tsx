import type { Metadata } from "next";
import Image from "next/image";
import ShareButton from "@/components/shared/ShareButton";
import { notFound } from "next/navigation";
import PublicNewsAttachmentsWrapper from "@/components/news/PublicNewsAttachmentsWrapper";
import { getPublicNewsItemById } from "@/lib/data/publicNews";
import {
  absolutizeOpenGraphUrl,
  canonicalFromPath,
} from "@/lib/seo/absolutizeMediaUrl";
import { plainTextExcerpt } from "@/lib/seo/plainTextExcerpt";
import { getPublicTenantForServerPage } from "@/lib/tenant/serverTenant";
import { requestMetadataBase } from "@/lib/tenant/requestMetadataBase";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";
import PageBanner from "@/components/clubs/PageBanner";
import JsonLd from "@/components/seo/JsonLd";
import { newsArticleLd } from "@/lib/seo/structuredData";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ articleId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const { articleId } = await params;
  const sp = await searchParams;
  const tenant = await getPublicTenantForServerPage(sp);
  const item = await getPublicNewsItemById(articleId, tenant);

  if (!item) {
    return { title: "News" };
  }

  const metadataBase = await requestMetadataBase();
  const path = `/news/${encodeURIComponent(articleId)}`;
  const canonical = canonicalFromPath(path, metadataBase);
  const description =
    plainTextExcerpt(item.content) ??
    `${item.title} — ${tenant?.displayName ?? "News"}.`;
  const ogImage = absolutizeOpenGraphUrl(
    item.imageUrl || item.image,
    metadataBase,
  );

  return {
    title: item.title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "article",
      title: item.title,
      description,
      url: canonical,
      publishedTime: item.publishDate?.toISOString(),
      images: ogImage ? [{ url: ogImage, alt: item.title }] : undefined,
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title: item.title,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

export default async function NewsArticlePage({ params, searchParams }: Props) {
  const { articleId } = await params;
  const sp = await searchParams;
  const tenant = await getPublicTenantForServerPage(sp);
  const item = await getPublicNewsItemById(articleId, tenant);

  if (!item) notFound();

  // Show the stored address as-is: uploads are relative ("/uploads/…") and work on every host.
  // (The absolute form built for link previews points at the current host, which next/image rejects.)
  const heroSrc = (item.imageUrl || item.image || "").trim();
  const hero = heroSrc || null;
  const dateLine = [
    item.publishDate
      ? item.publishDate.toLocaleDateString("en-AU", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "",
    item.author ?? "",
  ]
    .filter(Boolean)
    .join(" · ");

  const metadataBase = await requestMetadataBase();
  const articleLd = newsArticleLd({
    headline: item.title,
    url: canonicalFromPath(`/news/${encodeURIComponent(articleId)}`, metadataBase),
    datePublished: item.publishDate?.toISOString(),
    image: absolutizeOpenGraphUrl(item.imageUrl || item.image, metadataBase),
    publisher: tenant?.displayName ?? "News",
    description: plainTextExcerpt(item.content),
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <JsonLd data={articleLd} />
      <article className="mx-auto max-w-4xl px-4 py-8 sm:py-10">
        <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200">
          <PageBanner
            flat
            kicker="News"
            title={item.title}
            subtitle={dateLine || undefined}
            back={{ href: "/news", label: "All news" }}
          />

          <div className="space-y-6 p-5 sm:p-8">
            <ShareButton tone="solid" title={item.title} text={item.title} />
            {hero && (
              <div className="overflow-hidden rounded-2xl ring-1 ring-slate-200">
                <Image
                  src={hero}
                  alt={item.title}
                  width={1200}
                  height={630}
                  className="h-auto max-h-[480px] w-full object-cover"
                  unoptimized
                  priority
                />
              </div>
            )}

            <PublicNewsAttachmentsWrapper
              item={item}
              heroImageUrl={item.imageUrl || item.image}
            />

            {item.content ? (
              <div
                className="prose prose-slate max-w-none [&>p]:mb-3 [&>h2]:text-xl [&>h2]:font-bold [&>h2]:mt-6 [&>h2]:mb-2 [&>h3]:text-lg [&>h3]:font-bold [&>h3]:mt-4 [&>h3]:mb-2 [&>ul]:mb-3 [&>ol]:mb-3"
                dangerouslySetInnerHTML={{
                  __html: sanitizeSiteHtml(item.content),
                }}
              />
            ) : null}
          </div>
        </div>
      </article>
    </div>
  );
}
