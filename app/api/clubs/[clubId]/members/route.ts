// app/api/clubs/[clubId]/members/route.ts
// Complete API: Create member + List members (with unique ID check)
// Both methods require authentication and club-level scope validation.

import { recordMemberChange } from "@/lib/members/changeHistory";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { protectMember } from "@/lib/members/sharing";
import { getSession } from "@/lib/auth/session";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { clubMemberFilter, getClubMemberLinks } from "@/lib/clubs/clubPortalData";
import clientPromise from "@/lib/mongodb";
import {
  requirePermission,
  requireAnyPermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";

// Helper to generate member ID
function generateMemberId(clubShortName: string, sequence: number): string {
  const paddedSequence = sequence.toString().padStart(7, "0");
  return `${clubShortName}-${paddedSequence}`;
}

// Helper to find next available member ID
async function getNextAvailableMemberId(
  db: Db,
  clubId: string,
  clubShortName: string
): Promise<string> {
  let sequence = 1;
  let memberId = generateMemberId(clubShortName, sequence);

  // Keep incrementing until we find an unused ID
  while (true) {
    const existing = await db.collection("members").findOne({ memberId });

    if (!existing) {
      // This ID is available
      return memberId;
    }

    sequence++;
    memberId = generateMemberId(clubShortName, sequence);

    // Safety check to prevent infinite loop
    if (sequence > 10000) {
      throw new Error(
        "Unable to generate unique member ID after 10000 attempts"
      );
    }
  }
}

// POST - Create new member
async function POST_handler(
  request: NextRequest,
  { params }: { params: Promise<{ clubId: string }> }
) {
  const areaDenied = await areaGuard("members", "POST");
  if (areaDenied) return areaDenied;

  // Require member.create permission and club-level scope
  const { response: authRes } = await requireAnyPermission(request, [
    "member.create",
    "club.members",
    "system.manage",
  ]);
  if (authRes) return authRes;

  try {
    const { clubId } = await params; // This is the slug

    const { response: scopeRes } = await requireResourceAccess(request, "club", clubId);
    if (scopeRes) return scopeRes;


    const client = await clientPromise;
    const db = client.db(dbName());

    // Find club by slug
    const club = await db.collection("clubs").findOne({ slug: clubId });
    if (!club) {
      console.error("❌ Club not found");
      return NextResponse.json({ error: "Club not found" }, { status: 404 });
    }

    // Get form data
    const formData = await request.json();

    // Get club's short name for member ID prefix
    const clubShortName =
      club.shortName || club.slug.substring(0, 3).toUpperCase();

    // Get next available member ID (checks for uniqueness)
    const memberId = await getNextAvailableMemberId(db, club.id, clubShortName);


    // Create member document
    const memberData = {
      memberId,
      clubId: club.id, // ✅ Use club.id
      personalInfo: formData.personalInfo,
      contact: formData.contact,
      address: formData.address,
      healthcare: formData.healthcare,
      emergencyContacts: formData.emergencyContacts || [],
      membership: formData.membership,
      roles: formData.roles || [],
      playerInfo: formData.playerInfo || null,
      medical: formData.medical,
      familyRelationships: formData.familyRelationships || [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };


    // Insert member
    const result = await db.collection("members").insertOne(memberData);
    await recordMemberChange(db, { memberId: String(memberData.memberId), clubId: String(memberData.clubId), action: "create", reason: "Added by a club" });


    // Handle family relationships - add reverse relationships
    if (
      formData.familyRelationships &&
      formData.familyRelationships.length > 0
    ) {
      for (const rel of formData.familyRelationships) {
        if (rel.relatedMemberId) {
          // Add reverse relationship to the related member
          await db.collection("members").updateOne(
            { memberId: rel.relatedMemberId },
            {
              $push: {
                familyRelationships: {
                  relationshipId: `famrel-${Date.now()}-reverse`,
                  relatedMemberId: memberId,
                  relationshipType: rel.relationshipType,
                  forwardRelation: rel.reverseRelation,
                  reverseRelation: rel.forwardRelation,
                },
              },
            } as unknown as import("mongodb").UpdateFilter<import("mongodb").Document>,
          );
        }
      }
    }


    return NextResponse.json({
      ...memberData,
      _id: result.insertedId,
    });
  } catch (error: unknown) {
    console.error("💥 Error creating member:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to create member",
      },
      { status: 500 }
    );
  }
}

// GET - List all members in club
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubId: string }> }
) {
  // Require at minimum club.view and scope to the requested club
  const { response: authRes } = await requirePermission(request, "club.members");
  if (authRes) return authRes;

  try {
    const { clubId } = await params; // This is the slug

    const { response: scopeRes } = await requireResourceAccess(request, "club", clubId);
    if (scopeRes) return scopeRes;


    const client = await clientPromise;
    const db = client.db(dbName());

    // Find club by slug
    const club = await db.collection("clubs").findOne({ slug: clubId });

    if (!club) {
      console.error("❌ Club not found with slug:", clubId);
      return NextResponse.json({ error: "Club not found" }, { status: 404 });
    }

    // ✅ Get all members using club.id

    // Members of the club: primary club, or registered with it (e.g. also plays here)
    const members = await db
      .collection("members")
      .find(clubMemberFilter(String(club.id)))
      .sort({ "personalInfo.lastName": 1, "personalInfo.firstName": 1 })
      .collation({ locale: "en", strength: 2 })
      .toArray();

    // Teams (linked) and positions held, for the members list
    const links = await getClubMemberLinks(db, club, members);
    const viewer = await getSession().catch(() => null);
    return NextResponse.json(
      members.map((m) => protectMember(m, viewer)).map((m) => ({
        ...m,
        clubTeams: links[String(m.memberId)]?.teams ?? [],
        positions: links[String(m.memberId)]?.positions ?? [],
      })),
    );
  } catch (error) {
    console.error("💥 Error fetching members:", error);
    return NextResponse.json(
      { error: "Failed to fetch members" },
      { status: 500 }
    );
  }
}

export const POST = auditedRoute(POST_handler);
