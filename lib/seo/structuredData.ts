// lib/seo/structuredData.ts — schema.org JSON-LD for the public site (rich results in search).
// Pure builders. Only public facts go in: a match, a club or association, a news article. Never a person's name or details
// beyond what the page already shows to everyone, and nothing at all for player or official profiles.

type Json = Record<string, unknown>;

/** JSON for a <script type="application/ld+json">, safe to place in HTML (no way to close the script early). */
export function jsonLdString(data: Json | Json[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

const clean = <T extends Json>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")) as T;

export function breadcrumbLd(items: { name: string; url: string }[]): Json {
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })) };
}

export function organizationLd(o: { name: string; url: string; logo?: string | null; kind: "association" | "club"; sameAs?: string[] }): Json {
  return clean({ "@context": "https://schema.org", "@type": o.kind === "club" ? "SportsClub" : "SportsOrganization", name: o.name, url: o.url, logo: o.logo ?? undefined, sport: "Field hockey", sameAs: o.sameAs?.length ? o.sameAs : undefined });
}

const EVENT_STATUS: Record<string, string> = { cancelled: "EventCancelled", postponed: "EventPostponed", abandoned: "EventCancelled" };

export function sportsEventLd(m: { name: string; startDate: string; url: string; homeTeam: string; awayTeam: string; status?: string; venueName?: string | null; address?: string | null }): Json | null {
  if (!m.startDate || Number.isNaN(new Date(m.startDate).getTime())) return null;
  const status = EVENT_STATUS[String(m.status ?? "").toLowerCase()] ?? "EventScheduled";
  return clean({
    "@context": "https://schema.org", "@type": "SportsEvent", name: m.name, sport: "Field hockey", startDate: m.startDate, url: m.url,
    eventStatus: `https://schema.org/${status}`,
    homeTeam: { "@type": "SportsTeam", name: m.homeTeam }, awayTeam: { "@type": "SportsTeam", name: m.awayTeam },
    location: m.venueName || m.address ? clean({ "@type": "Place", name: m.venueName ?? m.address ?? undefined, address: m.address ?? undefined }) : undefined,
  });
}

export function newsArticleLd(a: { headline: string; url: string; datePublished?: string | null; image?: string | null; publisher: string; description?: string | null }): Json {
  return clean({
    "@context": "https://schema.org", "@type": "NewsArticle", headline: a.headline.slice(0, 110), mainEntityOfPage: a.url,
    datePublished: a.datePublished && !Number.isNaN(new Date(a.datePublished).getTime()) ? new Date(a.datePublished).toISOString() : undefined,
    image: a.image ?? undefined, description: a.description ?? undefined, publisher: { "@type": "Organization", name: a.publisher },
  });
}
