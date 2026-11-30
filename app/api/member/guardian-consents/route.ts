// /api/member/guardian-consents
//   GET   ?childId=  consents recorded for a child you are guardian of, with what is currently agreed
//   POST  give consent for a child (a parent, guardian or carer linked to the child)
//   PATCH withdraw (all, or some purposes)
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import type { Db } from "mongodb";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { POLICY_VERSION, activePurposes, needsGuardianConsent, validateGrant, withdraw, type Consent, type Purpose } from "@/lib/privacy/consent";

const COL = "guardian_consents";

/** Is the signed-in member recorded as a guardian of the child? */
async function isGuardian(db: Db, guardianId: string, childId: string) {
  const g = await db.collection("members").findOne({ memberId: guardianId }, { projection: { guardianOf: 1, children: 1, dependents: 1 } });
  const c = await db.collection("members").findOne({ memberId: childId }, { projection: { guardians: 1, "contact.guardians": 1, "personalInfo.dateOfBirth": 1, "address.country": 1, country: 1 } });
  const listed = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : (x as { memberId?: string })?.memberId)) : []);
  const gd = g as Record<string, unknown> | null;
  const cd = c as Record<string, unknown> | null;
  const ok = !!gd && !!cd && (listed(gd.guardianOf).includes(childId) || listed(gd.children).includes(childId) || listed(gd.dependents).includes(childId) || listed(cd.guardians).includes(guardianId) || listed((cd.contact as Record<string, unknown> | undefined)?.guardians).includes(guardianId));
  return { ok, child: cd };
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  const childId = new URL(request.url).searchParams.get("childId") ?? "";
  if (!me || !childId) return NextResponse.json({ error: "Missing child" }, { status: 400 });
  const { ok } = await isGuardian(db, me, childId);
  if (!ok) return NextResponse.json({ error: "You aren't recorded as this child's guardian" }, { status: 403 });
  const rows = (await db.collection(COL).find({ memberId: childId }).sort({ grantedAt: -1 }).toArray()) as unknown as Consent[];
  return NextResponse.json({ consents: rows.map(({ ...r }) => { delete (r as { _id?: unknown })._id; return r; }), active: [...activePurposes(rows)] });
}

async function POST_handler(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  const b = (await request.json().catch(() => ({}))) as { childId?: string; purposes?: unknown; relationship?: string; method?: string; note?: string };
  if (!me || !b.childId) return NextResponse.json({ error: "Missing child" }, { status: 400 });
  const problems = validateGrant(b, { childId: b.childId, guardianId: me });
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const { ok, child } = await isGuardian(db, me, b.childId);
  if (!ok) return NextResponse.json({ error: "You aren't recorded as this child's guardian" }, { status: 403 });
  const dob = (child?.personalInfo as { dateOfBirth?: string } | undefined)?.dateOfBirth;
  if (!needsGuardianConsent(dob, ((child?.address as { country?: string } | undefined)?.country ?? (child?.country as string | undefined)))) return NextResponse.json({ error: "This person is old enough to give their own consent" }, { status: 409 });
  const doc: Consent = {
    consentId: randomUUID(), memberId: b.childId, guardianMemberId: me, guardianName: session.name, relationship: b.relationship ?? "parent",
    purposes: b.purposes as Purpose[], grantedAt: new Date().toISOString(), method: (b.method as Consent["method"]) ?? "portal", recordedBy: session.userId, ...(b.note ? { note: b.note.slice(0, 500) } : {}), version: POLICY_VERSION,
  };
  await db.collection(COL).insertOne({ ...doc });
  return NextResponse.json({ consent: doc }, { status: 201 });
}

async function PATCH_handler(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const me = await resolveSessionMemberId(db, session);
  const b = (await request.json().catch(() => ({}))) as { consentId?: string; purposes?: Purpose[] };
  const found = b.consentId ? ((await db.collection(COL).findOne({ consentId: b.consentId })) as unknown as Consent | null) : null;
  if (!me || !found) return NextResponse.json({ error: "Consent not found" }, { status: 404 });
  const { ok } = await isGuardian(db, me, found.memberId);
  if (!ok) return NextResponse.json({ error: "You aren't recorded as this child's guardian" }, { status: 403 });
  const w = withdraw(found, b.purposes, session.userId);
  await db.collection(COL).updateOne({ consentId: found.consentId }, { $set: { withdrawnAt: w.withdrawnAt ?? null, withdrawnBy: w.withdrawnBy, withdrawnPurposes: w.withdrawnPurposes ?? [] } } as never);
  return NextResponse.json({ ok: true });
}

export const POST = auditedRoute(POST_handler);
export const PATCH = auditedRoute(PATCH_handler);
