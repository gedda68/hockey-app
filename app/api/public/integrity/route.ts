// /api/public/integrity
//   POST  lodge a concern. Signed in: it's recorded as yours (unless you choose anonymous). Anonymous: you get a
//         reference and a private key to check progress; nothing links the report to you.
//   GET   ?ref=&key=  progress of an anonymous report (status only)
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { rateLimitResponse } from "@/lib/rateLimit";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { validateLodge, type Category } from "@/lib/integrity/rules";
import { CASES, buildCase, hashKey, newKey, placeCase } from "@/lib/integrity/server";

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "integrity-report");
  if (limited) return limited;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const problems = validateLodge(b as never);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const session = await getSession();
  const anonymous = b.anonymous === true || !session;
  const me = !anonymous && session ? await resolveSessionMemberId(db, session) : null;
  const clubId = typeof b.clubId === "string" && b.clubId ? b.clubId : !anonymous ? session?.clubId ?? undefined : undefined;
  const associationId = typeof b.associationId === "string" && b.associationId ? b.associationId : !anonymous ? session?.associationId ?? undefined : undefined;
  if (!clubId && !associationId) return NextResponse.json({ error: "Choose the club or association this is about" }, { status: 400 });
  const respondentId = typeof b.respondentId === "string" && b.respondentId ? b.respondentId : null;
  const place = await placeCase(db, clubId, associationId, [me, respondentId].filter(Boolean) as string[]);
  const key = anonymous ? newKey() : undefined;
  const c = buildCase({
    channel: anonymous ? "anonymous" : "member", complainantId: me, lodgedBy: anonymous ? undefined : session?.userId,
    category: b.category as Category, summary: String(b.summary), description: String(b.description), incidentDate: typeof b.incidentDate === "string" ? b.incidentDate : undefined,
    respondentId, respondentName: typeof b.respondentName === "string" ? b.respondentName : undefined, place, accessKeyHash: key ? hashKey(key) : undefined,
  });
  await db.collection(CASES).insertOne({ ...c });
  return NextResponse.json({ ref: c.ref, ...(key ? { key, note: "Keep this reference and key. They are the only way to check progress, and they can't be recovered." } : {}), status: c.status }, { status: 201 });
}

export async function GET(request: NextRequest) {
  const limited = rateLimitResponse(request, "integrity-status");
  if (limited) return limited;
  const u = new URL(request.url);
  const ref = u.searchParams.get("ref") ?? "", key = u.searchParams.get("key") ?? "";
  if (!ref || !key) return NextResponse.json({ error: "Enter your reference and key" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const c = (await db.collection(CASES).findOne({ ref, accessKeyHash: hashKey(key) })) as Record<string, unknown> | null;
  if (!c) return NextResponse.json({ error: "No report matches that reference and key" }, { status: 404 });
  const d = c.decision as { confirmedBy?: string; outcome?: string } | undefined;
  return NextResponse.json({ ref: c.ref, status: c.status, updatedAt: c.updatedAt, outcome: d?.confirmedBy ? d.outcome : undefined });
}
