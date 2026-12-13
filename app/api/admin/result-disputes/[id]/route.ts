// PATCH /api/admin/result-disputes/[id]
//   { action: "request_info" | "reply" | "uphold" | "dismiss" | "withdraw", text?, correctedTo?: { homeScore, awayScore } }
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { loadOrgTree } from "@/lib/auth/accountServer";
import { orgRelation } from "@/lib/auth/accountRules";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { actOnDispute, DISPUTES, type Actor } from "@/lib/disputes/server";
import type { DisputeAction } from "@/lib/disputes/rules";

const ACTIONS: DisputeAction[] = ["request_info", "reply", "uphold", "dismiss", "withdraw"];

async function requireActor(): Promise<Actor | null> {
  const s = await getFreshSession();
  if (!s) return null;
  return { userId: s.userId, name: s.name, memberId: s.memberId ? String(s.memberId) : null, role: s.role, clubId: s.clubId ?? null, associationId: s.associationId ?? null };
}

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const { id } = await params;
  const b = await request.json().catch(() => ({}));
  if (!ACTIONS.includes(b.action)) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const db = await getDatabase();
  const doc = await db.collection(DISPUTES).findOne({ disputeId: id });
  let ancestors: string[] = [];
  if (doc && actor.associationId) {
    const tree = await loadOrgTree(db);
    if (orgRelation(tree, { ...actor, kind: "user", id: actor.userId } as never, { associationId: String(doc.associationId) }) === "below") ancestors = [actor.associationId];
  }
  const ct = b.correctedTo && typeof b.correctedTo === "object" ? { homeScore: Number(b.correctedTo.homeScore), awayScore: Number(b.correctedTo.awayScore) } : undefined;
  const r = await actOnDispute(db, actor, id, b.action, { text: typeof b.text === "string" ? b.text : "", correctedTo: ct, ancestors });
  return r.ok ? NextResponse.json({ ok: true, dispute: r.dispute }) : NextResponse.json({ error: r.error }, { status: r.status });
}

export const PATCH = auditedRoute(PATCH_handler);
