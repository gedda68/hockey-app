// PATCH /api/admin/accounts/handover/[id]
//   { action: "accept" | "decline" | "cancel" }                the person asked, or whoever started it
//   { action: "tick", key, done }                              tick an item off the hand-back checklist
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { respondToHandover, tickChecklist, type Actor } from "@/lib/auth/adminHandoverServer";

const requireSession = () => getFreshSession();

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  if (!s) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const actor: Actor = { userId: s.userId, username: s.username, name: s.name, email: s.email, memberId: s.memberId ? String(s.memberId) : null, role: s.role, clubId: s.clubId ?? null, associationId: s.associationId ?? null, kind: "user", id: s.userId };
  const { id } = await params;
  const b = await request.json().catch(() => ({}));
  const db = await getDatabase();
  const r = b.action === "tick"
    ? await tickChecklist(db, actor, id, String(b.key ?? ""), b.done !== false)
    : ["accept", "decline", "cancel"].includes(b.action) ? await respondToHandover(db, actor, id, b.action) : null;
  if (!r) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  return r.ok ? NextResponse.json({ ok: true, handover: r.handover }) : NextResponse.json({ error: r.error }, { status: r.status });
}

export const PATCH = auditedRoute(PATCH_handler);
