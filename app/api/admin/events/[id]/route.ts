// app/api/admin/events/[id]/route.ts
// Admin API - GET one event, PUT update event, DELETE event
import { areaGuard } from "@/lib/access/enforce";

import { archiveDelete } from "@/lib/audit/archiveDelete";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { MongoClient, ObjectId } from "mongodb";
import { requireRole } from "@/lib/auth/middleware";
import { guardEvent, sessionCoversOrgDb } from "@/lib/events/eventAccess";
import { shareEventToSocial, type SocialShareResult } from "@/lib/events/socialShare";
import { APP_URL } from "@/lib/email/client";
import { eventSharingFields } from "@/lib/events/visibility";
import { eventOwner } from "@/lib/access/orgScope";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { MEDIA_CONTENT_ADMIN_ROLES } from "@/lib/auth/mediaContentRoles";
import { writeFile, mkdir, unlink } from "fs/promises";
import path from "path";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

const uri = process.env.MONGODB_URI!;

// GET - One event (for the edit form)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { response } = await requireRole(request, MEDIA_CONTENT_ADMIN_ROLES);
  if (response) return response;

  const { id } = await params;
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName());
    const or: Record<string, unknown>[] = [{ id }];
    if (ObjectId.isValid(id)) or.push({ _id: new ObjectId(id) });
    const e = await db.collection("events").findOne({ $or: or, deleted: { $ne: true } });
    if (!e) return NextResponse.json({ error: "Event not found" }, { status: 404 });
    const denied = await guardEvent(e);
    if (denied) return denied;
    const iso = (v: unknown) => (v as Date | undefined)?.toISOString?.() ?? v;
    return NextResponse.json({
      ...e,
      _id: e._id.toString(),
      startDate: iso(e.startDate),
      endDate: iso(e.endDate),
      createdAt: iso(e.createdAt),
      updatedAt: iso(e.updatedAt),
    });
  } catch (error) {
    console.error("Error loading event:", error);
    return NextResponse.json({ error: "Failed to load event" }, { status: 500 });
  } finally {
    await client.close();
  }
}

// PUT - Update event
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const areaDenied = await areaGuard("comms", "PUT");
  if (areaDenied) return areaDenied;

  const { response } = await requireRole(request, MEDIA_CONTENT_ADMIN_ROLES);
  if (response) return response;

  const client = new MongoClient(uri);

  try {
    const { id } = await params;
    const contentType = request.headers.get("content-type") || "";
    let updateData: Record<string, unknown> = {};
    let newFeaturedImage: string | null = null;
    let newFlyer: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();

      const eventJson = formData.get("event");
      if (eventJson) {
        updateData = JSON.parse(eventJson as string);
      }

      // Handle new image
      const imageFile = formData.get("featuredImage") as File | null;
      if (imageFile && imageFile.size > 0) {
        newFeaturedImage = await uploadFile(imageFile, "events/images");
      }

      // Handle new flyer
      const flyerFile = formData.get("flyer") as File | null;
      if (flyerFile && flyerFile.size > 0) {
        newFlyer = await uploadFile(flyerFile, "events/flyers");
      }
    } else {
      updateData = await request.json();
    }

    await client.connect();
    const database = client.db(dbName());
    const eventsCollection = database.collection("events");

    const idOrClauses: Record<string, unknown>[] = [{ id }];
    if (ObjectId.isValid(id)) idOrClauses.push({ _id: new ObjectId(id) });

    // Get existing event
    const existing = await eventsCollection.findOne({ $or: idOrClauses });

    if (!existing) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }
    const deniedPut = await guardEvent(existing);
    if (deniedPut) return deniedPut;
    // An event can't be handed to an organisation the editor doesn't cover.
    if (updateData.organization && typeof updateData.organization === "object") {
      const moved = eventOwner({ organization: updateData.organization as never, references: existing.references });
      if (moved && !(await sessionCoversOrgDb(moved)) && (await getFreshSession())?.role !== "super-admin") return NextResponse.json({ error: "Forbidden - you can't move an event to another organisation" }, { status: 403 });
    }

    // Delete old files if replacing
    if (
      newFeaturedImage &&
      existing.images?.featured?.startsWith("/uploads/")
    ) {
      await deleteFile(existing.images.featured);
    }
    if (newFlyer && existing.flyer?.startsWith("/uploads/")) {
      await deleteFile(existing.flyer);
    }

    // Sanitise rich-text HTML before storing — prevents stored XSS (S7)
    if (typeof updateData.fullDescription === "string") {
      updateData.fullDescription = sanitizeSiteHtml(updateData.fullDescription);
    }

    // Prepare update
    const wantsSocial = updateData.shareToSocial === true;
    delete updateData.shareToSocial;
    const update: Record<string, unknown> = {
      ...updateData,
      updatedAt: new Date(),
    };
    // Only an association can share an event down; a club's event stays with the club.
    if ("calendarPropagation" in updateData || "sharing" in updateData) {
      const orgType = (updateData.organization as { type?: string } | undefined)?.type ?? (existing.organization as { type?: string } | undefined)?.type;
      Object.assign(update, eventSharingFields(orgType, updateData));
    }

    // Postponing moves the event to its new date (the original is kept) so it stays on the public list.
    if (updateData.status === "postponed" && typeof updateData.postponedTo === "string" && updateData.postponedTo) {
      const to = new Date(updateData.postponedTo);
      if (!Number.isNaN(to.getTime())) {
        update.postponedTo = to;
        update.startDate = to;
        update.endDate = to;
        update.originalStartDate = existing.originalStartDate ?? existing.startDate;
        delete updateData.startDate;
        delete updateData.endDate;
      }
    }

    if (updateData.startDate != null && updateData.startDate !== "") {
      update.startDate = new Date(String(updateData.startDate));
    }
    if (updateData.endDate != null && updateData.endDate !== "") {
      update.endDate = new Date(String(updateData.endDate));
    }
    if (newFeaturedImage) {
      update["images.featured"] = newFeaturedImage;
    }
    if (newFlyer) {
      update.flyer = newFlyer;
    }

    const result = await eventsCollection.findOneAndUpdate(
      { _id: existing._id },
      { $set: update },
      { returnDocument: "after" },
    );

    let social: SocialShareResult | undefined;
    if (wantsSocial && result) {
      const me = await getFreshSession();
      social = me ? await shareEventToSocial(database, me, result as Record<string, unknown>, APP_URL).catch(() => ({ status: "not-connected" as const })) : { status: "not-allowed", reason: "Not signed in" };
    }

    return NextResponse.json({
      ...result,
      ...(social ? { social } : {}),
      _id: result?._id.toString(),
      startDate: result?.startDate.toISOString(),
      endDate: result?.endDate?.toISOString(),
      createdAt: result?.createdAt.toISOString(),
      updatedAt: result?.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error("Error updating event:", error);
    return NextResponse.json(
      { error: `Failed to update event: ${error instanceof Error ? error.message : String(error)}` },
      { status: 500 },
    );
  } finally {
    await client.close();
  }
}

// DELETE - Soft delete event
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const areaDenied = await areaGuard("comms", "DELETE");
  if (areaDenied) return areaDenied;

  const { response } = await requireRole(request, MEDIA_CONTENT_ADMIN_ROLES);
  if (response) return response;

  const client = new MongoClient(uri);

  try {
    const { id } = await params;
    const searchParams = request.nextUrl.searchParams;
    const hard = searchParams.get("hard") === "true";

    await client.connect();
    const database = client.db(dbName());
    const eventsCollection = database.collection("events");

    const idOrClausesDel: Record<string, unknown>[] = [{ id }];
    if (ObjectId.isValid(id)) idOrClausesDel.push({ _id: new ObjectId(id) });

    const event = await eventsCollection.findOne({ $or: idOrClausesDel });

    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }
    const deniedDel = await guardEvent(event);
    if (deniedDel) return deniedDel;

    if (hard) {
      // Hard delete - remove from database and delete files
      if (event.images?.featured?.startsWith("/uploads/")) {
        await deleteFile(event.images.featured);
      }
      if (event.flyer?.startsWith("/uploads/")) {
        await deleteFile(event.flyer);
      }
      if (event.documents) {
        for (const doc of event.documents) {
          if (doc.url.startsWith("/uploads/")) {
            await deleteFile(doc.url);
          }
        }
      }

      await archiveDelete(eventsCollection, { _id: event._id });
    } else {
      // Soft delete
      await eventsCollection.updateOne(
        { _id: event._id },
        {
          $set: {
            deleted: true,
            deletedAt: new Date(),
            updatedAt: new Date(),
          },
        },
      );
    }

    return NextResponse.json({ success: true, hard });
  } catch (error) {
    console.error("Error deleting event:", error);
    return NextResponse.json(
      { error: "Failed to delete event" },
      { status: 500 },
    );
  } finally {
    await client.close();
  }
}

// Helpers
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

async function deleteFile(url: string): Promise<void> {
  try {
    const filepath = path.join(process.cwd(), "public", url);
    await unlink(filepath);
  } catch (err) {
    // File already deleted or doesn't exist
    console.log("File not found or already deleted:", url);
  }
}
