// GET /api/admin/credential-ladders/[associationId]?kind=coach|umpire   the ordered levels (default ladder if none set)
// PUT /api/admin/credential-ladders/[associationId]  { kind, levels: [{ key, label }] }   association administrators
// Order in the list is the order of the ladder: first is lowest.

import { areaGuard } from "@/lib/access/enforce";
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
const LADDER_KINDS = ["coach", "umpire", "technical"];

async function GET_handler(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const { associationId } = await params;
  const kind = new URL(request.url).searchParams.get("kind") ?? "coach";
  if (!LADDER_KINDS.includes(kind)) return NextResponse.json({ error: "Ladders exist for coach, umpire and technical" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  return NextResponse.json({ associationId, kind, levels: await loadLadder(db, associationId, kind as Kind) });
}

async function PUT_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("training", "PUT");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { associationId } = await params;
  const bodyKind = ((await request.clone().json().catch(() => ({}))) as { kind?: string }).kind;
  const allowed = bodyKind === "umpire" || bodyKind === "technical" ? ["super-admin", "association-admin", "assoc-competition"] : ["super-admin", "association-admin"];
  if (!allowed.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (session.role !== "super-admin") {
    const g = await assertScopeMatch(session, "association", associationId);
    if (g) return g;
  }
  const body = (await request.json().catch(() => ({}))) as { kind?: string; levels?: { key?: string; label?: string }[] };
  if (!body.kind || !LADDER_KINDS.includes(body.kind)) return NextResponse.json({ error: "kind must be coach, umpire or technical" }, { status: 400 });
  const raw = body.levels ?? [];
  const levels = raw.map((l, i) => ({ key: String(l.key ?? "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-"), label: String(l.label ?? "").trim(), rank: i + 1 }));
  if (levels.length < 2 || levels.some((l) => !l.key || !l.label)) return NextResponse.json({ error: "A ladder needs at least two levels, each with a name" }, { status: 422 });
  if (new Set(levels.map((l) => l.key)).size !== levels.length) return NextResponse.json({ error: "Two levels have the same name" }, { status: 422 });

  const db = (await clientPromise).db(dbName());

  // A level that something depends on can't be removed.
  const before = await loadLadder(db, associationId, body.kind as Kind);
  const keys = new Set(levels.map((l) => l.key));
  const removed = before.map((l) => l.key).filter((k) => !keys.has(k));
  if (removed.length) {
    if (body.kind === "umpire") {
      const req = await db.collection("officiating_requirements").findOne({ associationId });
      const used = ((req?.rules ?? []) as { minLevelKey: string }[]).find((r) => removed.includes(r.minLevelKey));
      if (used) return NextResponse.json({ error: `The level "${used.minLevelKey}" is used by a minimum-level rule. Change the rule first.` }, { status: 422 });
    } else {
      const win = await db.collection("nomination_windows").findOne({ "requiredAccreditation.minLevelKey": { $in: removed }, status: { $in: ["draft", "open", "closed"] } });
      if (win) return NextResponse.json({ error: `The level "${win.requiredAccreditation.minLevelKey}" is required by the window "${win.title}". Change the window first.` }, { status: 422 });
    }
  }

  await db.collection("credential_ladders").updateOne({ associationId, kind: body.kind }, { $set: { associationId, kind: body.kind, levels, updatedBy: session.userId, updatedAt: new Date().toISOString() } }, { upsert: true });

  // Credentials hold a copy of their level's rank; keep it in step with the new order. A level that was removed
  // stops counting (rank 0) until it is put back.
  for (const l of levels) {
    await db.collection("member_credentials").updateMany({ associationId, kind: body.kind, levelKey: l.key }, { $set: { levelRank: l.rank, levelLabel: l.label } });
  }
  if (removed.length) await db.collection("member_credentials").updateMany({ associationId, kind: body.kind, levelKey: { $in: removed } }, { $set: { levelRank: 0 } });
  return NextResponse.json({ associationId, kind: body.kind, levels });
}

export const GET = GET_handler;
export const PUT = auditedRoute(PUT_handler);
