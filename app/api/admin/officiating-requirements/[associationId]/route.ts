// GET /api/admin/officiating-requirements/[associationId]
// PUT /api/admin/officiating-requirements/[associationId]  { rules: [{ seasonCompetitionId?, matchLevel?, umpireGroup?, minLevelKey }] }
// The minimum umpire level for a slot, by division and match type (e.g. finals need a higher level). The most
// specific rule wins. Levels are from the association's umpire ladder.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { loadLadder } from "@/lib/credentials/access";
import type { RequirementRule } from "@/lib/officiating/suitability";

type Params = { params: Promise<{ associationId: string }> };
const EDITORS = ["super-admin", "association-admin", "assoc-competition"];

async function GET_handler(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const { associationId } = await params;
  const db = (await clientPromise).db(dbName());
  const doc = await db.collection("officiating_requirements").findOne({ associationId });
  // Match levels are the association's own codes (from its umpire payment schedule); default to the common two.
  const sched = await db.collection("association_umpire_payment_schedules").findOne({ associationId });
  const labels = (sched?.matchLevelLabels ?? {}) as Record<string, string>;
  const fromRates = ((sched?.rates ?? []) as { matchLevel?: string }[]).map((r) => String(r.matchLevel ?? "")).filter(Boolean);
  const keys = [...new Set([...Object.keys(labels), ...fromRates])];
  const matchLevels = (keys.length ? keys : ["league", "finals"]).map((k) => ({ key: k, label: labels[k] ?? k }));
  return NextResponse.json({ associationId, rules: doc?.rules ?? [], ladder: await loadLadder(db, associationId, "umpire"), matchLevels });
}

async function PUT_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("competitions", "PUT");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!EDITORS.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { associationId } = await params;
  if (session.role !== "super-admin") {
    const g = await assertScopeMatch(session, "association", associationId);
    if (g) return g;
  }
  const body = (await request.json().catch(() => ({}))) as { rules?: RequirementRule[] };
  const db = (await clientPromise).db(dbName());
  const ladder = await loadLadder(db, associationId, "umpire");
  const rules = (body.rules ?? []).map((r) => ({
    ...(r.seasonCompetitionId ? { seasonCompetitionId: String(r.seasonCompetitionId) } : {}),
    ...(r.matchLevel ? { matchLevel: String(r.matchLevel) } : {}),
    ...(r.umpireGroup ? { umpireGroup: String(r.umpireGroup) } : {}),
    minLevelKey: String(r.minLevelKey ?? ""),
  }));
  const bad = rules.find((r) => !ladder.some((l) => l.key === r.minLevelKey));
  if (bad) return NextResponse.json({ error: `"${bad.minLevelKey}" is not a level on the umpire ladder` }, { status: 422 });
  await db.collection("officiating_requirements").updateOne({ associationId }, { $set: { associationId, rules, updatedBy: session.userId, updatedAt: new Date().toISOString() } }, { upsert: true });
  return NextResponse.json({ associationId, rules });
}

export const GET = GET_handler;
export const PUT = auditedRoute(PUT_handler);
