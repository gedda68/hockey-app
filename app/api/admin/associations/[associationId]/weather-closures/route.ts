// /api/admin/associations/[associationId]/weather-closures
//   GET  ?day=YYYY-MM-DD   the grounds with matches that day and how many each (to choose from)
//   POST { day, venueName?, pitchId?, action: "postponed" | "cancelled" | "reinstate", reason?, note?, dryRun? }
// Postpones or cancels every match not yet started at that ground on that day (or puts them back on), and tells the players,
// guardians, appointed officials and followers. dryRun lists the matches without changing anything.
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { brisbaneDay, closureTargets, isReason, type ClosureFixture } from "@/lib/fixtures/disruption";
import { closeDay, loadDay } from "@/lib/fixtures/weatherClosure";

type Params = { params: Promise<{ associationId: string }> };
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ACTIONS = ["postponed", "cancelled", "reinstate"] as const;

async function guard(request: NextRequest, associationId: string) {
  const auth = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (auth.response) return { response: auth.response };
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return { response: scope.response };
  return {};
}

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "GET");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const g = await guard(request, associationId);
  if (g.response) return g.response;
  const day = String(new URL(request.url).searchParams.get("day") ?? "");
  if (!brisbaneDay(day)) return NextResponse.json({ error: "Choose a date" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const rows = await loadDay(db, associationId, day);
  const ground = new Map<string, { venueName: string; scheduled: number; postponed: number }>();
  for (const x of closureTargets(rows as ClosureFixture[], { day, action: "postponed" })) { const k = String(x.venueName ?? "Venue not set"); const e = ground.get(k) ?? { venueName: k, scheduled: 0, postponed: 0 }; e.scheduled++; ground.set(k, e); }
  for (const x of closureTargets(rows as ClosureFixture[], { day, action: "reinstate" })) { const k = String(x.venueName ?? "Venue not set"); const e = ground.get(k) ?? { venueName: k, scheduled: 0, postponed: 0 }; e.postponed++; ground.set(k, e); }
  return NextResponse.json({ day, grounds: [...ground.values()].sort((a, b) => a.venueName.localeCompare(b.venueName)) });
}

async function POST_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fixtures", "POST");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const g = await guard(request, associationId);
  if (g.response) return g.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as Doc;
  const action = String(b.action ?? "") as (typeof ACTIONS)[number];
  if (!ACTIONS.includes(action)) return NextResponse.json({ error: "Choose postpone, cancel or put back on" }, { status: 400 });
  const day = String(b.day ?? "");
  if (!brisbaneDay(day)) return NextResponse.json({ error: "Choose a date" }, { status: 400 });
  if (action !== "reinstate" && !isReason(b.reason)) return NextResponse.json({ error: "Choose the reason" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const result = await closeDay(db, {
    associationId, day, action, ...(b.venueName ? { venueName: String(b.venueName) } : {}), ...(b.pitchId ? { pitchId: String(b.pitchId) } : {}),
    ...(isReason(b.reason) ? { reason: b.reason } : {}), ...(b.note ? { note: String(b.note).slice(0, 300) } : {}), by: session.userId, byName: session.name,
  }, { dryRun: b.dryRun === true });
  return NextResponse.json(result);
}
export const POST = auditedRoute(POST_handler);
