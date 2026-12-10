import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { escapeRegex } from "@/lib/utils/regex";
import { getPublicTenantFromRequest } from "@/lib/tenant/requestTenant";
import { publicNewsMongoFilter } from "@/lib/portal/newsScope";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";
import { searchPublicPlayers } from "@/lib/search/playerSearch";

export const dynamic = "force-dynamic";

type SearchResult = {
  kind: "news" | "club" | "team" | "player";
  id: string;
  title: string;
  subtitle?: string;
  href: string;
};

async function resolveAllowedClubIds(
  tenant: PublicTenantPayload | null,
): Promise<string[] | null> {
  if (!tenant) return null; // apex → all clubs
  if (tenant.kind === "club") return [tenant.id];

  const client = await clientPromise;
  const db = client.db(dbName());
  const rows = await db
    .collection("clubs")
    .find(
      {
        active: true,
        $or: [{ associationId: tenant.id }, { parentAssociationId: tenant.id }],
      },
      { projection: { id: 1 } },
    )
    .toArray();
  return rows
    .map((r) => (typeof r.id === "string" ? r.id : ""))
    .filter(Boolean);
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const qRaw = String(searchParams.get("q") ?? "").trim();
    const q = qRaw.length > 80 ? qRaw.slice(0, 80) : qRaw;
    if (q.length < 2) {
      return NextResponse.json({ q, results: [] as SearchResult[] });
    }

    // Search stays inside the club or association the person is on. Only ?all=1 (the "Everywhere" choice) looks beyond it.
    const everywhere = searchParams.get("all") === "1";
    let tenant = everywhere ? null : await getPublicTenantFromRequest(request);
    const assocParam = everywhere ? "" : String(searchParams.get("assoc") ?? "").trim().slice(0, 80);
    if (assocParam) {
      const a = await (await clientPromise).db(dbName()).collection("associations").findOne({ $or: [{ associationId: assocParam }, { slug: assocParam }] }, { projection: { associationId: 1 } });
      if (!a?.associationId) return NextResponse.json({ q, results: [] as SearchResult[] });
      tenant = { kind: "association", id: String(a.associationId) } as PublicTenantPayload;
    }
    let allowedClubIds = await resolveAllowedClubIds(tenant);
    if (tenant?.kind === "association" && allowedClubIds && allowedClubIds.length === 0) {
      return NextResponse.json({ q, results: [] as SearchResult[] });
    }

    const client = await clientPromise;
    const db = client.db(dbName());

    // A club's own site searches that club only: its news, its teams and its players. Nothing else is looked at.
    const clubParam = everywhere ? "" : String(searchParams.get("club") ?? "").trim().slice(0, 80);
    let clubScope: PublicTenantPayload | null = null;
    if (clubParam) {
      const c = await db.collection("clubs").findOne({ active: true, $or: [{ id: clubParam }, { slug: clubParam }] }, { projection: { id: 1 } });
      const cid = c ? String(c.id ?? "") : "";
      if (!cid || (allowedClubIds && !allowedClubIds.includes(cid))) return NextResponse.json({ q, results: [] as SearchResult[] });
      clubScope = { kind: "club", id: cid } as PublicTenantPayload;
      allowedClubIds = [cid];
    }

    const re = new RegExp(escapeRegex(q), "i");
    const now = new Date();

    const [newsRows, clubRows, teamRows, playerHits] = await Promise.all([
      db
        .collection("news")
        .find({
          ...publicNewsMongoFilter(clubScope ?? tenant),
          active: true,
          publishDate: { $lte: now },
          expiryDate: { $gte: now },
          $or: [{ title: { $regex: re } }, { content: { $regex: re } }],
        })
        .sort({ publishDate: -1 })
        .limit(10)
        .project({ id: 1, title: 1, publishDate: 1, author: 1 })
        .toArray(),
      clubScope ? Promise.resolve([]) : db
        .collection("clubs")
        .find(
          {
            active: true,
            ...(allowedClubIds ? { id: { $in: allowedClubIds } } : {}),
            $or: [
              { name: { $regex: re } },
              { title: { $regex: re } },
              { shortName: { $regex: re } },
              { abbreviation: { $regex: re } },
              { slug: { $regex: re } },
            ],
          },
          { projection: { id: 1, slug: 1, name: 1, title: 1, shortName: 1, abbreviation: 1 } },
        )
        .sort({ name: 1, title: 1 })
        .limit(12)
        .toArray(),
      db
        .collection("teams")
        .find(
          {
            ...(allowedClubIds ? { clubId: { $in: allowedClubIds } } : {}),
            status: { $in: ["active", "inactive"] },
            $or: [{ name: { $regex: re } }, { displayName: { $regex: re } }, { teamId: { $regex: re } }],
          },
          { projection: { teamId: 1, clubId: 1, name: 1, displayName: 1, ageCategory: 1 } },
        )
        .sort({ displayName: 1, name: 1 })
        .limit(20)
        .toArray(),
      // A failure in player search must not take down news/club/team results.
      searchPublicPlayers(db, q, { allowedClubIds }).catch((err) => {
        console.error("Player search error:", err);
        return [];
      }),
    ]);

    const clubIdSet = new Set<string>();
    for (const t of teamRows) {
      if (typeof t.clubId === "string" && t.clubId.trim()) clubIdSet.add(t.clubId.trim());
    }

    for (const p of playerHits) if (p.rosterOnly && p.clubId) clubIdSet.add(p.clubId);

    const clubsForTeams =
      clubIdSet.size > 0
        ? await db
            .collection("clubs")
            .find({ active: true, id: { $in: [...clubIdSet] } }, { projection: { id: 1, name: 1, title: 1, slug: 1 } })
            .toArray()
        : [];
    const clubLabelById = new Map<string, { name: string; slug: string }>();
    for (const c of clubsForTeams) {
      const id = typeof c.id === "string" ? c.id : "";
      const slug = typeof c.slug === "string" ? c.slug : id;
      const name = String(c.name ?? c.title ?? "").trim();
      if (id && name) clubLabelById.set(id, { name, slug });
    }

    const results: SearchResult[] = [];

    for (const n of newsRows) {
      const id = String(n.id ?? n._id ?? "").trim();
      const title = String(n.title ?? "").trim();
      if (!id || !title) continue;
      const author = typeof n.author === "string" ? n.author.trim() : "";
      const d = n.publishDate instanceof Date ? n.publishDate.toLocaleDateString("en-AU") : "";
      results.push({
        kind: "news",
        id,
        title,
        subtitle: [author, d].filter(Boolean).join(" · ") || undefined,
        href: "/news",
      });
    }

    for (const c of clubRows) {
      const id = String(c.id ?? "").trim();
      const slug = String(c.slug ?? id).trim();
      const name = String(c.name ?? c.title ?? "").trim();
      if (!id || !slug || !name) continue;
      const shortName = String(c.shortName ?? c.abbreviation ?? "").trim();
      results.push({
        kind: "club",
        id,
        title: name,
        subtitle: shortName || undefined,
        href: `/clubs/${encodeURIComponent(slug)}`,
      });
    }

    for (const t of teamRows) {
      const teamId = String(t.teamId ?? "").trim();
      const clubId = typeof t.clubId === "string" ? t.clubId.trim() : "";
      if (!teamId || !clubId) continue;
      const club = clubLabelById.get(clubId);
      if (!club) continue;
      const title = String(t.displayName ?? t.name ?? teamId).trim();
      const age = typeof t.ageCategory === "string" ? t.ageCategory : "";
      results.push({
        kind: "team",
        id: teamId,
        title,
        subtitle: [club.name, age].filter(Boolean).join(" · ") || undefined,
        href: `/clubs/${encodeURIComponent(club.slug)}/teams`,
      });
    }

    for (const p of playerHits) {
      const seasons =
        p.seasonCount > 0
          ? `${p.seasonCount} season${p.seasonCount === 1 ? "" : "s"}`
          : "";
      results.push({
        kind: "player",
        id: p.memberId,
        title: p.displayName,
        subtitle: [p.teamNames.join(" / "), seasons].filter(Boolean).join(" · ") || undefined,
        // A player with no counted stat yet has no player page; their team page is where they are listed.
        href: p.rosterOnly ? `/clubs/${encodeURIComponent(clubLabelById.get(p.clubId ?? "")?.slug ?? p.clubId ?? "")}/teams` : `/competitions/players/${encodeURIComponent(p.memberId)}`,
      });
    }

    return NextResponse.json({ q, tenant, results });
  } catch (error) {
    console.error("Search API error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}

