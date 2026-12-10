import SearchClient from "@/components/website/search/SearchClient";

export const metadata = {
  title: "Search",
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 80) : "");
  return <SearchClient query={q} clubKey={one(sp.club) || undefined} assocKey={one(sp.assoc) || undefined} everywhere={sp.all === "1"} />;
}

