// GET  /api/admin/club-site?clubId=…  → header image, menu names, sponsors and every page (with content)
// PUT  /api/admin/club-site           → save header image, menu names and sponsors
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { asOwnerType, authorizeClubSite } from "@/lib/public/clubSiteAdmin";
import { normalizeSiteConfig } from "@/lib/public/clubSiteContent";
import { PublicPartnerRowsSchema } from "@/lib/tenant/partnerRowsZod";

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams;
  const ownerType = asOwnerType(sp.get("ownerType"));
  const auth = await authorizeClubSite(request, sp.get("clubId") ?? "", ownerType);
  if ("response" in auth && auth.response) return auth.response;
  const { db, club, clubId } = auth as Exclude<typeof auth, { response: NextResponse }>;
  const pages = await db.collection("club_site_pages").find({ clubId }).sort({ order: 1, title: 1 }).toArray();
  return NextResponse.json({
    ownerType,
    club: { id: clubId, slug: String(club.slug ?? clubId), name: String(club.name ?? club.title ?? "") },
    config: normalizeSiteConfig(club.site, ownerType),
    sponsors: Array.isArray(club.publicPartners) ? club.publicPartners : [],
    pages: pages.map((p) => ({
      pageId: String(p.pageId), kind: p.kind, key: p.key, slug: p.slug, title: p.title, menuLabel: p.menuLabel,
      html: p.html ?? "", heading: p.heading ?? "", mainLabel: p.mainLabel ?? "", sections: Array.isArray(p.sections) ? p.sections : [], published: p.published !== false, order: p.order ?? 0, placement: p.placement === "more" ? "more" : "menu", group: typeof p.group === "string" ? p.group : "", updatedAt: p.updatedAt,
    })),
  });
}

const Body = z.object({
  clubId: z.string().min(1),
  ownerType: z.enum(["club", "association"]).optional(),
  config: z.unknown().optional(),
  sponsors: PublicPartnerRowsSchema.optional(),
});

async function PUT_handler(request: NextRequest) {
  const areaDenied = await areaGuard("comms", "PUT");
  if (areaDenied) return areaDenied;

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const ownerType = asOwnerType(parsed.data.ownerType);
  const auth = await authorizeClubSite(request, parsed.data.clubId, ownerType);
  if ("response" in auth && auth.response) return auth.response;
  const { db, clubId, ownerCollection, ownerKey } = auth as Exclude<typeof auth, { response: NextResponse }>;

  const $set: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.config !== undefined) $set.site = normalizeSiteConfig(parsed.data.config, ownerType);
  if (parsed.data.sponsors) {
    $set.publicPartners = parsed.data.sponsors.map((r) => ({
      name: r.name.trim(),
      ...(r.url?.trim() && /^https?:\/\//i.test(r.url.trim()) ? { url: r.url.trim() } : {}),
      ...(r.logoUrl?.trim() && /^(\/|https:\/\/)/.test(r.logoUrl.trim()) ? { logoUrl: r.logoUrl.trim() } : {}),
      ...(r.category ? { category: r.category } : {}),
    }));
  }
  await db.collection(ownerCollection).updateOne(ownerKey, { $set });
  return NextResponse.json({ success: true });
}
export const PUT = auditedRoute(PUT_handler);
