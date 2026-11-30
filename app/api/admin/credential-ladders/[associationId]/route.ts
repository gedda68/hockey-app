// GET /api/admin/credential-ladders/[associationId]?kind=coach|umpire   the ordered levels (default ladder if none set)
// PUT /api/admin/credential-ladders/[associationId]  { kind, levels: [{ key, label }] }   association administrators
// Order in the list is the order of the ladder: first is lowest.

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { loadLadder } from "@/lib/credentials/access";
import type { Kind } from "@/lib/credentials/rules";

type Params = { params: Promise<{ associationId: string }> };
const LADDER_KINDS = ["coach", "umpire"];

async function GET_handler(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const { associationId } = await params;
  const kind = new URL(request.url).searchParams.get("kind") ?? "coach";
  if (!LADDER_KINDS.includes(kind)) return NextResponse.json({ error: "Ladders exist for coach and umpire" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  return NextResponse.json({ associationId, kind, levels: await loadLadder(db, associationId, kind as Kind) });
}

async function PUT_handler(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!["super-admin", "association-admin"].includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { associationId } = await params;
  if (session.role !== "super-admin") {
    const g = await assertScopeMatch(session, "association", associationId);
    if (g) return g;
  }
  const body = (await request.json().catch(() => ({}))) as { kind?: string; levels?: { key?: string; label?: string }[] };
  if (!body.kind || !LADDER_KINDS.includes(body.kind)) return NextResponse.json({ error: "kind must be coach or umpire" }, { status: 400 });
  const raw = body.levels ?? [];
  const levels = raw.map((l, i) => ({ key: String(l.key ?? "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-"), label: String(l.label ?? "").trim(), rank: i + 1 }));
  if (levels.length < 2 || levels.some((l) => !l.key || !l.label)) return NextResponse.json({ error: "A ladder needs at least two levels, each with a name" }, { status: 422 });
  if (new Set(levels.map((l) => l.key)).size !== levels.length) return NextResponse.json({ error: "Two levels have the same name" }, { status: 422 });

  const db = (await clientPromise).db(dbName());
  await db.collection("credential_ladders").updateOne({ associationId, kind: body.kind }, { $set: { associationId, kind: body.kind, levels, updatedBy: session.userId, updatedAt: new Date().toISOString() } }, { upsert: true });
  return NextResponse.json({ associationId, kind: body.kind, levels });
}

export const GET = GET_handler;
export const PUT = auditedRoute(PUT_handler);
