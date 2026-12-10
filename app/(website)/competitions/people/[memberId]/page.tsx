import PersonPageClient from "@/components/website/PersonPageClient";

export const dynamic = "force-dynamic";

/** A person's public page, reached from search results. The club/association the search was in is carried in the address. */
export default async function PersonPage({ params, searchParams }: { params: Promise<{ memberId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { memberId } = await params;
  const sp = await searchParams;
  const one = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v) ?? ""; };
  const qs = new URLSearchParams();
  for (const k of ["club", "assoc", "all"]) if (one(k)) qs.set(k, one(k));
  const q = one("q");
  const scope = qs.toString() ? `?${qs.toString()}` : "";
  // Back to the same search (same scope) the person came from.
  const back = new URLSearchParams(qs); if (q) back.set("q", q);
  const clubSearch = one("club") ? `/clubs/${encodeURIComponent(one("club"))}/search` : "/search";
  return <PersonPageClient memberId={decodeURIComponent(memberId)} scopeQuery={scope} backHref={`${clubSearch}${back.toString() ? `?${back.toString()}` : ""}`} />;
}
