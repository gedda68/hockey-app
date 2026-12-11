// POST /api/admin/club-site/pages → add a custom page (it gets its own menu item)
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { asOwnerType, authorizeClubSite } from "@/lib/public/clubSiteAdmin";
import { cleanLabel, slugify } from "@/lib/public/clubSiteContent";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";
import { cleanGroup, cleanHeading, cleanMainLabel, cleanPlacement, cleanSections } from "@/lib/public/clubSiteMenu";

const Body = z.object({
  clubId: z.string().min(1),
  ownerType: z.enum(["club", "association"]).optional(),
  title: z.string().trim().min(1).max(120),
  menuLabel: z.string().max(60).optional(),
  html: z.string().max(400_000).default(""),
  heading: z.string().max(80).optional(),
  mainLabel: z.string().max(30).optional(),
  sections: z.array(z.object({ id: z.string().max(40).optional(), label: z.string().max(60), heading: z.string().max(80).optional(), html: z.string().max(200_000).default("") })).max(8).optional(),
  published: z.boolean().default(true),
  placement: z.enum(["menu", "more"]).optional(),
  group: z.string().max(30).optional(),
  order: z.number().int().min(0).max(999).default(0),
});

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("comms", "POST");
  if (areaDenied) return areaDenied;

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const ownerType = asOwnerType(parsed.data.ownerType);
  const auth = await authorizeClubSite(request, parsed.data.clubId, ownerType);
  if ("response" in auth && auth.response) return auth.response;
  const { db, clubId, user } = auth as Exclude<typeof auth, { response: NextResponse }>;

  const col = db.collection("club_site_pages");
  const base = slugify(parsed.data.title);
  let slug = base;
  for (let i = 2; await col.findOne({ clubId, kind: "custom", slug }, { projection: { _id: 1 } }); i++) slug = `${base}-${i}`;

  const doc = {
    pageId: `page-${randomUUID()}`, clubId, ownerType, kind: "custom" as const, slug,
    title: parsed.data.title, menuLabel: cleanLabel(parsed.data.menuLabel, cleanLabel(parsed.data.title, "Page")),
    html: sanitizeSiteHtml(parsed.data.html), heading: cleanHeading(parsed.data.heading), mainLabel: cleanMainLabel(parsed.data.mainLabel), sections: cleanSections(parsed.data.sections, sanitizeSiteHtml), published: parsed.data.published, order: parsed.data.order, placement: cleanPlacement(parsed.data.placement), group: cleanGroup(parsed.data.group),
    createdAt: new Date(), updatedAt: new Date(), updatedBy: String((user as { userId?: string; username?: string }).userId ?? (user as { username?: string }).username ?? ""),
  };
  await col.insertOne(doc);
  return NextResponse.json({ success: true, pageId: doc.pageId, slug });
}
export const POST = auditedRoute(POST_handler);
