// POST /api/public/problem-report  { kind, message, path?, contactOk?, clubId?, associationId? }
// Anyone can report a problem; signed-in people are recorded as the reporter (contact details only if they agree).
// The report goes to the club or association it came from, and its admins are emailed. Rate limited.
import { dbName } from "@/lib/dbName";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { rateLimitResponse } from "@/lib/rateLimit";
import { sendEmail, APP_URL } from "@/lib/email/client";
import { adminEmailsForScope } from "@/lib/sponsors/renewal";
import { cleanAgent, cleanPath, ProblemInput, PROBLEM_REPORTS, reportEmail } from "@/lib/support/problemReport";

export async function POST(request: NextRequest) {
  const limited = rateLimitResponse(request, "problem-report");
  if (limited) return limited;
  const parsed = ProblemInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the details" }, { status: 400 });
  const b = parsed.data;
  const session = await getSession();
  const clubId = (session?.clubId || b.clubId || "") || undefined;
  const associationId = (!clubId ? session?.associationId || b.associationId || "" : "") || undefined;
  const path = cleanPath(b.path);
  const by = session && b.contactOk ? String(session.email ?? "") : "";
  const now = new Date().toISOString();
  const db = (await clientPromise).db(dbName());
  const doc = {
    reportId: randomUUID(), kind: b.kind, message: b.message, path, agent: cleanAgent(request.headers.get("user-agent")),
    ...(clubId ? { clubId } : {}), ...(associationId ? { associationId } : {}),
    reportedBy: session?.userId ?? null, contact: by || null, status: "new", createdAt: now, updatedAt: now,
  };
  await db.collection(PROBLEM_REPORTS).insertOne({ ...doc });

  // Best effort: a failed email never loses the report.
  try {
    const scopeType = clubId ? "club" : associationId ? "association" : null;
    const scopeId = clubId ?? associationId;
    if (scopeType && scopeId) {
      const to = (await adminEmailsForScope(db, scopeType, [scopeId])).slice(0, 5);
      const mail = reportEmail({ kind: b.kind, message: b.message, path, by: by || undefined }, `${APP_URL}/admin/problem-reports`);
      await Promise.all(to.map((t) => sendEmail({ to: t, ...mail }).catch(() => null)));
    }
  } catch (e) {
    console.error("problem report email:", e);
  }
  return NextResponse.json({ ok: true, reportId: doc.reportId }, { status: 201 });
}
