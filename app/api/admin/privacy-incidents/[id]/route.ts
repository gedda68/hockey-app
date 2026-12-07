// PATCH /api/admin/privacy-incidents/[id] — one step: contain | assess | review | record_regulator | record_individuals | close
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { applyAction, type Action, type Incident } from "@/lib/privacy/breach";
import { INCIDENTS, withClocks } from "../route";

const ACTIONS: Action[] = ["contain", "assess", "review", "record_regulator", "record_individuals", "close"];

async function PATCH_handler(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const areaDenied = await areaGuard("incidents", "PATCH");
  if (areaDenied) return areaDenied;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: Action } & Record<string, unknown>;
  if (!body.action || !ACTIONS.includes(body.action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const found = await db.collection(INCIDENTS).findOne({ incidentId: id });
  if (!found) return NextResponse.json({ error: "Incident not found" }, { status: 404 });
  const inc = found as unknown as Incident;
  if (session.role !== "super-admin") {
    const denied = inc.associationId ? await assertScopeMatch(session, "association", inc.associationId) : inc.clubId ? await assertScopeMatch(session, "club", inc.clubId) : NextResponse.json({ error: "Only a platform administrator manages this incident" }, { status: 403 });
    if (denied) return denied;
  }
  const applied = applyAction(inc, body.action, { userId: session.userId, name: session.name, role: session.role }, body as never);
  if (!applied.ok) return NextResponse.json({ error: applied.error }, { status: applied.status });
  const now = new Date().toISOString();
  await db.collection(INCIDENTS).updateOne({ incidentId: id }, { $set: { ...applied.patch, updatedAt: now }, $push: { steps: applied.step } } as never);
  return NextResponse.json({ incident: withClocks({ ...inc, ...applied.patch, steps: [...inc.steps, applied.step], updatedAt: now }) });
}
export const PATCH = auditedRoute(PATCH_handler);
