// PUT    /api/admin/club-site/pages/[pageId] → edit a custom page, or write a built-in page (pageId "builtin-info" …)
// DELETE /api/admin/club-site/pages/[pageId] → remove a custom page (built-in pages are cleared instead)
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { asOwnerType, authorizeClubSite } from "@/lib/public/clubSiteAdmin";
import { cleanLabel } from "@/lib/public/clubSiteContent";
import { siteKind, type SiteOwnerType } from "@/lib/public/clubSiteMenu";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";
import { cleanGroup, cleanHeading, cleanMainLabel, cleanPlacement, cleanSections } from "@/lib/public/clubSiteMenu";

const Body = z.object({
  clubId: z.string().min(1),
  ownerType: z.enum(["club", "association"]).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  menuLabel: z.string().max(60).optional(),
  html: z.string().max(400_000).optional(),
  heading: z.string().max(80).optional(),
  mainLabel: z.string().max(30).optional(),
  sections: z.array(z.object({ id: z.string().max(40).optional(), label: z.string().max(60), heading: z.string().max(80).optional(), html: z.string().max(200_000).default("") })).max(8).optional(),
  published: z.boolean().optional(),
  placement: z.enum(["menu", "more"]).optional(),
  group: z.string().max(30).optional(),
  order: z.number().int().min(0).max(999).optional(),
});

const builtinKey = (pageId: string, type: SiteOwnerType): string | null => {
  const k = pageId.startsWith("builtin-") ? pageId.slice(8) : "";
  return siteKind(type).builtins.includes(k) ? k : null;
};

async function PUT_handler(request: NextRequest, { params }: { params: Promise<{ pageId: string }> }) {
  const areaDenied = await areaGuard("comms", "PUT");
  if (areaDenied) return areaDenied;

  const { pageId } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const ownerType = asOwnerType(parsed.data.ownerType);
  const auth = await authorizeClubSite(request, parsed.data.clubId, ownerType);
  if ("response" in auth && auth.response) return auth.response;
  const { db, clubId } = auth as Exclude<typeof auth, { response: NextResponse }>;
  const col = db.collection("club_site_pages");
  const b = parsed.data;
  const $set: Record<string, unknown> = { updatedAt: new Date() };
  if (b.html !== undefined) $set.html = sanitizeSiteHtml(b.html);
  if (b.published !== undefined) $set.published = b.published;
  if (b.heading !== undefined) $set.heading = cleanHeading(b.heading);
  if (b.mainLabel !== undefined) $set.mainLabel = cleanMainLabel(b.mainLabel);
  if (b.sections !== undefined) $set.sections = cleanSections(b.sections, sanitizeSiteHtml);

  const key = builtinKey(pageId, ownerType);
  if (key) {
    await col.updateOne({ clubId, kind: "builtin", key }, { $set, $setOnInsert: { pageId, clubId, kind: "builtin", key, title: key, menuLabel: key, order: 0, createdAt: new Date() } }, { upsert: true });
    return NextResponse.json({ success: true });
  }
  if (b.title !== undefined) $set.title = b.title;
  if (b.menuLabel !== undefined) $set.menuLabel = cleanLabel(b.menuLabel, cleanLabel(b.title, "Page"));
  if (b.order !== undefined) $set.order = b.order;
  if (b.placement !== undefined) $set.placement = cleanPlacement(b.placement);
  if (b.group !== undefined) $set.group = cleanGroup(b.group);
  const res = await col.updateOne({ clubId, kind: "custom", pageId }, { $set });
  if (!res.matchedCount) return NextResponse.json({ error: "Page not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}

async function DELETE_handler(request: NextRequest, { params }: { params: Promise<{ pageId: string }> }) {
  const areaDenied = await areaGuard("comms", "DELETE");
  if (areaDenied) return areaDenied;

  const { pageId } = await params;
  const sp = new URL(request.url).searchParams;
  const ownerType = asOwnerType(sp.get("ownerType"));
  const auth = await authorizeClubSite(request, sp.get("clubId") ?? "", ownerType);
  if ("response" in auth && auth.response) return auth.response;
  const { db, clubId } = auth as Exclude<typeof auth, { response: NextResponse }>;
  const key = builtinKey(pageId, ownerType);
  if (key) await db.collection("club_site_pages").deleteOne({ clubId, kind: "builtin", key });
  else await db.collection("club_site_pages").deleteOne({ clubId, kind: "custom", pageId });
  return NextResponse.json({ success: true });
}
export const PUT = auditedRoute(PUT_handler);
export const DELETE = auditedRoute(DELETE_handler);
