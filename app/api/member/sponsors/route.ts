/**
 * GET /api/member/sponsors
 * The partners and sponsors of the signed-in person's club and the associations above it, for the bottom bar.
 * Logos and links are public information (the same ones shown on the public site); nothing personal is returned.
 */

import { NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { sponsorGroups, associationOnlyGroups } from "@/lib/sponsors/groups";
import { ageOf } from "@/lib/chat/rules";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const db = await getDatabase();

    // Age-restricted sponsors (alcohol, gambling, tobacco, vaping) only reach people known to be 18 or over.
    // A login with no member record, or a member with no date of birth, counts as unknown.
    let isAdult = false;
    if (session.memberId) {
      const me = await db.collection("members").findOne({ memberId: String(session.memberId) }, { projection: { personalInfo: 1 } });
      isAdult = (ageOf(me?.personalInfo?.dateOfBirth) ?? -1) >= 18;
    }

    const assocDocs = await db.collection("associations").find({}, { projection: { associationId: 1, name: 1, parentAssociationId: 1, branding: 1, adRules: 1, partnerSchedule: 1 } }).limit(5000).toArray();
    const byId = new Map(assocDocs.map((a: any) => [String(a.associationId), a]));

    const clubRef = session.clubId || session.clubSlug || "";
    if (clubRef) {
      const club = await db.collection("clubs").findOne({ $or: [{ id: clubRef }, { clubId: clubRef }, { slug: clubRef }] }, { projection: { id: 1, clubId: 1, slug: 1, name: 1, publicPartners: 1, partnerSchedule: 1, parentAssociationId: 1 } });
      return NextResponse.json({ groups: sponsorGroups(club, byId, 4, isAdult) });
    }
    if (session.associationId) {
      return NextResponse.json({ groups: associationOnlyGroups({ associationId: session.associationId }, byId, 4, isAdult) });
    }
    return NextResponse.json({ groups: [] });
  } catch (e) {
    console.error("sponsors GET error:", e);
    return NextResponse.json({ error: "Failed to load" }, { status: 500 });
  }
}
