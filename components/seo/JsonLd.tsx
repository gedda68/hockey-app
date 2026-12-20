import { jsonLdString } from "@/lib/seo/structuredData";

/** Structured data for search engines. Server component; renders nothing when there is no data. */
export default function JsonLd({ data }: { data: Record<string, unknown> | (Record<string, unknown> | null)[] | null }) {
  const list = (Array.isArray(data) ? data : [data]).filter((d): d is Record<string, unknown> => !!d);
  if (!list.length) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(list) }} />;
}
