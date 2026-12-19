// /api/member/fantasy-player
//   GET  your setting, and whether you can use it (adults only)
//   PUT  { listed: boolean } choose whether you can be picked in fantasy league squads
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { canPlayFantasy } from "@/lib/fantasy/squadOptIn";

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
  return NextResponse.json({ listed: r.member.privacy?.fantasyPlayer === true, available: canPlayFantasy(dob instanceof Date ? dob.toISOString() : dob, r.member.privacy?.protected === true) });
}

async function PUT_handler(request: NextRequest) {
  const r = await me();
  if ("error" in r) return r.error;
  const body = (await request.json().catch(() => ({}))) as { listed?: unknown };
  if (typeof body.listed !== "boolean") return NextResponse.json({ error: "Say whether you want to be in fantasy squads." }, { status: 400 });
  const dob = r.member.personalInfo?.dateOfBirth;
  if (body.listed && !canPlayFantasy(dob instanceof Date ? dob.toISOString() : dob, r.member.privacy?.protected === true)) return NextResponse.json({ error: "Only members aged 18 or over can choose to be in fantasy league squads, and protected members cannot." }, { status: 403 });
  await r.db.collection("members").updateOne({ memberId: r.memberId }, { $set: { "privacy.fantasyPlayer": body.listed } });
  return NextResponse.json({ listed: body.listed });
}
export const PUT = auditedRoute(PUT_handler);
