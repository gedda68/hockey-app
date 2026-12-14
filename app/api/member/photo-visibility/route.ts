/* eslint-disable @typescript-eslint/no-explicit-any */
// /api/member/photo-visibility
//   GET  { shown } whether your profile photo may appear on public team and player pages (adults only; a child's depends on a parent or guardian's photo consent)
//   PUT  { shown: boolean }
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
  const member = memberId ? await db.collection("members").findOne({ memberId }, { projection: { privacy: 1, "personalInfo.dateOfBirth": 1, "personalInfo.photoUrl": 1 } }) : null;
  if (!member) return { error: NextResponse.json({ error: "Your login isn't linked to a member record." }, { status: 409 }) } as const;
  return { db, memberId, member } as const;
}
const isoDob = (m: Record<string, any>) => { const d = m.personalInfo?.dateOfBirth; return d instanceof Date ? d.toISOString() : (d as string | undefined); };

export async function GET() {
  const r = await me();
  if ("error" in r) return r.error;
  return NextResponse.json({ shown: r.member.privacy?.photoPublic === true, available: canBeListed(isoDob(r.member)) && !!r.member.personalInfo?.photoUrl });
}

async function PUT_handler(request: NextRequest) {
  const r = await me();
  if ("error" in r) return r.error;
  const body = (await request.json().catch(() => ({}))) as { shown?: unknown };
  if (typeof body.shown !== "boolean") return NextResponse.json({ error: "Say whether your photo may be shown." }, { status: 400 });
  if (!canBeListed(isoDob(r.member))) return NextResponse.json({ error: "Only members aged 18 or over can choose this. For a child, a parent or guardian gives photo consent." }, { status: 403 });
  await r.db.collection("members").updateOne({ memberId: r.memberId }, { $set: { "privacy.photoPublic": body.shown } });
  return NextResponse.json({ shown: body.shown });
}
export const PUT = auditedRoute(PUT_handler);
