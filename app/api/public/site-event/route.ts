// POST — privacy-safe site statistics: a page view, an outbound link click or a player profile view, counted per day
// for the club or association whose site it is (worked out from the host). No visitor is identified.
import { namablePlayerIds } from "@/lib/analytics/namedPlayers";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { rateLimitResponse } from "@/lib/rateLimit";
import { isAutomated } from "@/lib/sponsors/track";
import { resolvePublicTenantFromRequest } from "@/lib/tenant/publicTenantRequest";
import { utcDayString } from "@/lib/analytics/partnerStripClick";
import { SITE_EVENT_KINDS, SITE_STATS_COLLECTION, cleanLabel, cleanLink, cleanMemberId, cleanPath } from "@/lib/analytics/siteStats";

const Body = z.object({
  kind: z.enum(SITE_EVENT_KINDS),
  path: z.string().max(400).optional(),
  url: z.string().max(600).optional(),
  memberId: z.string().max(80).optional(),
  label: z.string().max(200).optional(),
  division: z.string().max(120).optional(),
});

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "site-event");
  if (limited) return limited;
  try {
    const parsed = Body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Validation error" }, { status: 400 });
    if (isAutomated(request.headers.get("user-agent"))) return NextResponse.json({ ok: true, counted: false });
    const { kind } = parsed.data;
    const ref = kind === "page" ? cleanPath(parsed.data.path) : kind === "link" ? cleanLink(parsed.data.url) : cleanMemberId(parsed.data.memberId);
    if (!ref) return NextResponse.json({ error: "Nothing to count" }, { status: 400 });
    const db = (await clientPromise).db(dbName());
    const tenant = await resolvePublicTenantFromRequest(request);
    if (!tenant) return NextResponse.json({ ok: true, counted: false });
    if (kind === "player" && !(await namablePlayerIds(db, [ref])).has(ref)) return NextResponse.json({ ok: true, counted: false }); // children, unknown ages and protected members are never recorded by name
    const day = utcDayString(), now = new Date().toISOString();
    const label = cleanLabel(parsed.data.label), division = cleanLabel(parsed.data.division);
    await db.collection(SITE_STATS_COLLECTION).updateOne(
      { scopeType: tenant.kind, scopeId: tenant.id, kind, ref, day },
      { $inc: { count: 1 }, $set: { updatedAt: now, ...(label ? { label } : {}), ...(division ? { division } : {}) }, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );
    return NextResponse.json({ ok: true, counted: true });
  } catch (e) {
    console.error("POST site-event error:", e);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
