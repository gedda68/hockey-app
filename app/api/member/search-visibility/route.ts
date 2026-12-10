// /api/member/search-visibility
//   GET  your setting, and whether you can use it (adults only)
//   PUT  { listed: boolean } choose whether your name can be found in your club's website search
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { canBeListed } from "@/lib/search/memberOptIn";

async function me() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const db = (await clientPromise).db(dbName());
  const memberId = await resolveSessionMemberId(db, session);
  const member = memberId ? await db.collection("members").findOne({ memberId }, { projection: { privacy: 1, "personalInfo.dateOfBirth": 1 } }) : null;
  if (!member) return { error: NextResponse.json({ error: "Your login isn't linked to a member record." }, { status: 409 }) } as const;
  return { db, memberId, member } as const;
}

export async function GET() {
  const r = await me();
  if ("error" in r) return r.error;
  const dob = r.member.personalInfo?.dateOfBirth;
  return NextResponse.json({ listed: r.member.privacy?.listedInClubSearch === true, available: canBeListed(dob instanceof Date ? dob.toISOString() : dob) });
}

async function PUT_handler(request: NextRequest) {
  const r = await me();
  if ("error" in r) return r.error;
  const body = (await request.json().catch(() => ({}))) as { listed?: unknown };
  if (typeof body.listed !== "boolean") return NextResponse.json({ error: "Say whether you want to be listed." }, { status: 400 });
  const dob = r.member.personalInfo?.dateOfBirth;
  if (body.listed && !canBeListed(dob instanceof Date ? dob.toISOString() : dob)) return NextResponse.json({ error: "Only members aged 18 or over can choose to be listed." }, { status: 403 });
  await r.db.collection("members").updateOne({ memberId: r.memberId }, { $set: { "privacy.listedInClubSearch": body.listed } });
  return NextResponse.json({ listed: body.listed });
}
export const PUT = auditedRoute(PUT_handler);
