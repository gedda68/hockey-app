// app/api/admin/events/route.ts
// Admin API — list all events (with scope filtering) and create new events.
//
// GET query params:
//   associationId  → events owned by / referencing this association
//   clubId         → events owned by / referencing this club
//   teamId         → events referencing this team
//   category       → filter by EventCategory
//   status         → filter by EventStatus
//   search         → case-insensitive name search
//   deleted        → "true" to include soft-deleted events
//   from / to      → ISO date range on startDate
//   limit          → max results (default 200)
import { areaGuard } from "@/lib/access/enforce";

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { MongoClient } from "mongodb";
import { requireRole } from "@/lib/auth/middleware";
import { MEDIA_CONTENT_ADMIN_ROLES } from "@/lib/auth/mediaContentRoles";
import { sessionCoversOrgDb } from "@/lib/events/eventAccess";
import { eventOwner } from "@/lib/access/orgScope";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { v4 as uuidv4 } from "uuid";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";
import { completePastEvents } from "@/lib/events/autoComplete";
import { shareEventToSocial, type SocialShareResult } from "@/lib/events/socialShare";
import { APP_URL } from "@/lib/email/client";
import { allowedPropagation, associationChain, associationEventConditions, clubChain, clubEventConditions } from "@/lib/events/visibility";

const uri = process.env.MONGODB_URI!;

// ── GET ───────────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const { response } = await requireRole(request, MEDIA_CONTENT_ADMIN_ROLES);
  if (response) return response;

  const client = new MongoClient(uri);

  try {
    const sp = request.nextUrl.searchParams;
    const associationId  = sp.get("associationId");
    const clubId         = sp.get("clubId");
    const teamId         = sp.get("teamId");
    const category       = sp.get("category");
    const status         = sp.get("status");
    const search         = sp.get("search");
    const includeDeleted = sp.get("deleted") === "true";
    const from           = sp.get("from");
    const to             = sp.get("to");
    const limit          = Math.min(parseInt(sp.get("limit") || "200"), 500);

    const query: Record<string, unknown> = {};

    // Only the organisations this login covers: the one asked for must be one of them, and with none asked for the list is
    // limited to their own club or association.
    const me = await getFreshSession();
    let effClub = clubId;
    let effAssoc = associationId;
    if (me && me.role !== "super-admin") {
      if (associationId) {
        if (!(await sessionCoversOrgDb({ type: "association", id: associationId }))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      } else if (clubId) {
        for (const k of clubId.split(",").map((x) => x.trim()).filter(Boolean)) {
          if (!(await sessionCoversOrgDb({ type: "club", id: k }))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      } else if (me.clubId) {
        effClub = me.clubId;
      } else if (me.associationId) {
        effAssoc = me.associationId;
      } else {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    if (!includeDeleted) {
      query.deleted = { $ne: true };
    }

    await client.connect();
    const db = client.db(dbName());

    // Scope filters: an organisation sees its own events plus what is shared down to it; a club's events are never
    // visible to another club or association.
    if (effAssoc) {
      const above = (await associationChain(db, effAssoc)).slice(1);
      query.$or = associationEventConditions(effAssoc, above);
    } else if (effClub) {
      // A club can be named by its id or its slug (older events used the slug) — accept both, comma-separated.
      const clubKeys = effClub.split(",").map((k) => k.trim()).filter(Boolean);
      query.$or = clubEventConditions(clubKeys, await clubChain(db, clubKeys));
    } else if (teamId) {
      query.$or = [
        { "organization.type": "team", "organization.id": teamId },
        { "references.teamIds": teamId },
      ];
    }

    if (category) query.category = category;
    if (status)   query.status   = status;

    if (search) {
      query.name = { $regex: search, $options: "i" };
    }

    if (from || to) {
      const range: Record<string, Date> = {};
      if (from) range.$gte = new Date(from);
      if (to)   range.$lte = new Date(to);
      query.startDate = range;
    }

    await completePastEvents(db);

    const events = await db
      .collection("events")
      .find(query)
      .sort({ startDate: -1 })
      .limit(limit)
      .toArray();

    const eventsFormatted = events.map((e) => ({
      ...e,
      _id: e._id.toString(),
      startDate: (e.startDate as Date)?.toISOString?.() ?? e.startDate,
      endDate:   (e.endDate  as Date)?.toISOString?.() ?? e.endDate,
      createdAt: (e.createdAt as Date)?.toISOString?.() ?? e.createdAt,
      updatedAt: (e.updatedAt as Date)?.toISOString?.() ?? e.updatedAt,
    }));

    return NextResponse.json({ events: eventsFormatted, count: eventsFormatted.length });
  } catch (error) {
    console.error("Error fetching events:", error);
    return NextResponse.json({ error: "Failed to fetch events" }, { status: 500 });
  } finally {
    await client.close();
  }
}

// ── POST ──────────────────────────────────────────────────────────────────────

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("comms", "POST");
  if (areaDenied) return areaDenied;
  const { response } = await requireRole(request, MEDIA_CONTENT_ADMIN_ROLES);
  if (response) return response;

  const client = new MongoClient(uri);

  try {
    const contentType = request.headers.get("content-type") || "";
    let eventData: Record<string, unknown> = {};
    let featuredImage: string | null = null;
    let flyerPdf: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const eventJson = formData.get("event");
      if (eventJson) {
        eventData = JSON.parse(eventJson as string);
      }

      const imageFile = formData.get("featuredImage") as File | null;
      if (imageFile && imageFile.size > 0) {
        featuredImage = await uploadFile(imageFile, "events/images");
      }

      const flyerFile = formData.get("flyer") as File | null;
      if (flyerFile && flyerFile.size > 0) {
        flyerPdf = await uploadFile(flyerFile, "events/flyers");
      }
    } else {
      eventData = await request.json();
    }

    // Sanitise rich-text HTML before storing — prevents stored XSS (S7)
    if (typeof eventData.fullDescription === "string") {
      eventData.fullDescription = sanitizeSiteHtml(eventData.fullDescription);
    }

    const name      = typeof eventData.name      === "string" ? eventData.name.trim() : "";
    const startRaw  = eventData.startDate;
    const orgRaw    = eventData.organization;

    if (!name || startRaw == null || String(startRaw) === "" || !orgRaw) {
      return NextResponse.json(
        { error: "Missing required fields: name, startDate, organization" },
        { status: 400 },
      );
    }

    const imagesRaw = eventData.images;
    const imagesObj =
      imagesRaw && typeof imagesRaw === "object" && !Array.isArray(imagesRaw)
        ? (imagesRaw as Record<string, unknown>)
        : {};

    await client.connect();
    const db = client.db(dbName());

    // The form knows the club by the id/slug in its link: store the club's real id and fill in its name so the
    // event shows on the club's public site and in the club's admin list.
    const refs = (eventData.references && typeof eventData.references === "object" ? { ...(eventData.references as Record<string, unknown>) } : {}) as Record<string, unknown>;
    const org = { ...(orgRaw as Record<string, unknown>) };
    const clubKey = typeof refs.clubId === "string" ? refs.clubId.trim() : "";
    if (clubKey) {
      const club = await db.collection("clubs").findOne({ $or: [{ id: clubKey }, { slug: clubKey }] });
      if (club) {
        refs.clubId = String(club.id ?? clubKey);
        if (!refs.associationId && club.associationId) refs.associationId = String(club.associationId);
        if (org.type === "club") {
          org.id = org.id ?? refs.clubId;
          if (!String(org.name ?? "").trim()) org.name = String(club.name ?? "");
        }
      }
    }
    eventData.references = refs;
    eventData.organization = org;

    // New events can only be created for an organisation this login covers.
    const target = eventOwner({ organization: org as never, references: refs as never });
    const poster = await getFreshSession();
    if (poster?.role !== "super-admin" && (!target || !(await sessionCoversOrgDb(target)))) {
      return NextResponse.json({ error: "Forbidden - you can't add events for that organisation" }, { status: 403 });
    }

    const now = new Date();
    const event = {
      id: uuidv4(),
      slug: generateSlug(name),
      ...eventData,
      // Ensure calendarPropagation defaults to "none" if not provided
      calendarPropagation: allowedPropagation((eventData.organization as { type?: string } | undefined)?.type, eventData.calendarPropagation),
      startDate: new Date(String(startRaw)),
      endDate:
        eventData.endDate != null && eventData.endDate !== ""
          ? new Date(String(eventData.endDate))
          : undefined,
      images: {
        featured:
          featuredImage ||
          (typeof imagesObj.featured === "string" ? imagesObj.featured : undefined),
        thumbnail:
          typeof imagesObj.thumbnail === "string" ? imagesObj.thumbnail : undefined,
        gallery: Array.isArray(imagesObj.gallery) ? imagesObj.gallery : [],
      },
      flyer: flyerPdf || eventData.flyer,
      createdAt: now,
      updatedAt: now,
      deleted: false,
      analytics: { views: 0, clicks: 0, registrations: 0 },
    };

    // calendarPropagation is stored on the event document.
    // The public /api/events route uses references.associationId + calendarPropagation
    // to surface this event in other org calendars at query time.

    const result = await db.collection("events").insertOne(event);

    // "Share on social media": never fails the save; says whether anything went out.
    let social: SocialShareResult | undefined;
    if (eventData.shareToSocial === true) {
      const me = await getFreshSession();
      social = me ? await shareEventToSocial(db, me, event as Record<string, unknown>, APP_URL).catch(() => ({ status: "not-connected" as const })) : { status: "not-allowed", reason: "Not signed in" };
    }

    return NextResponse.json({
      ...event,
      ...(social ? { social } : {}),
      _id: result.insertedId.toString(),
      startDate: event.startDate.toISOString(),
      endDate: event.endDate?.toISOString(),
      createdAt: event.createdAt.toISOString(),
      updatedAt: event.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error("Error creating event:", error);
    const detail = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: `Failed to create event: ${detail}` }, { status: 500 });
  } finally {
    await client.close();
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function uploadFile(file: File, subdir: string): Promise<string> {
  const uploadsDir = path.join(process.cwd(), "public", "uploads", subdir);
  await mkdir(uploadsDir, { recursive: true });
  const timestamp = Date.now();
  const extension = path.extname(file.name);
  const filename = `${timestamp}${extension}`;
  const filepath = path.join(uploadsDir, filename);
  const bytes = await file.arrayBuffer();
  await writeFile(filepath, Buffer.from(bytes));
  return `/uploads/${subdir}/${filename}`;
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const POST = auditedRoute(POST_handler);
