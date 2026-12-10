// A club's own search: its news, teams and players that are public. Nothing from other clubs.
import SearchClient from "@/components/website/search/SearchClient";

export const metadata = { title: "Search" };

export default async function ClubSearchPage({ params, searchParams }: { params: Promise<{ clubId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { clubId } = await params;
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  return <SearchClient query={q} clubKey={sp.all === "1" ? undefined : clubId} everywhere={sp.all === "1"} />;
}
