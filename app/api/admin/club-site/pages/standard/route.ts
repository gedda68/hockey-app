// POST /api/admin/club-site/pages/standard → create the usual About pages (Board Members, Life Members, Policies …) as drafts
// under the hamburger menu, for the association to fill in and publish. Pages that already exist are left alone.
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { asOwnerType, authorizeClubSite } from "@/lib/public/clubSiteAdmin";
import { slugify, STANDARD_ABOUT_PAGES, STANDARD_GROUP } from "@/lib/public/clubSiteMenu";

const Body = z.object({ clubId: z.string().min(1), ownerType: z.enum(["club", "association"]).optional() });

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
  const by = String((user as { userId?: string; username?: string }).userId ?? (user as { username?: string }).username ?? "");
  const created: string[] = [];
  let order = 0;
  for (const title of STANDARD_ABOUT_PAGES) {
    order += 1;
    const slug = slugify(title);
    if (await col.findOne({ clubId, kind: "custom", slug }, { projection: { _id: 1 } })) continue;
    await col.insertOne({
      pageId: `page-${randomUUID()}`, clubId, ownerType, kind: "custom", slug, title, menuLabel: title.slice(0, 24) === title ? title : title.slice(0, 24),
      html: "", heading: "", mainLabel: "", sections: [], published: false, order, placement: "more", group: STANDARD_GROUP,
      createdAt: new Date(), updatedAt: new Date(), updatedBy: by,
    });
    created.push(title);
  }
  return NextResponse.json({ success: true, created });
}
export const POST = auditedRoute(POST_handler);
