// /api/admin/squad-pools/[id]
//   GET    the squad
//   PATCH  { action: "add" | "keeper" | "cut" | "confirm" | "stage" | "pick" | "close", … }
//     add      { memberIds }                       add people to the current stage (members of the scope, financial, eligible)
//     keeper   { memberId, keeper }                mark a goalkeeper
//     cut      { memberIds }                       take people out of the current stage
//     confirm  {}                                  lock the stage and tell the players
//     stage    { name, kind: "cut"|"final", maxSize? }   start the next trial round, or the final squad
//     stage-members { memberIds }                 who stays in the current stage (what dragging between "still in" and "cut" saves)
//     week     { weekOf, teams: [{teamName, teamId?, memberIds, reserveIds}], name, maxTeam?, maxReserves? }   the whole week's teams (a draft, or named and the players told)
//     pick     { teamName, teamId?, weekOf, memberIds, maxSize?, note? }   pick a team for a week (training squads)
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { areaGuard } from "@/lib/access/enforce";
import { getDatabase } from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { closePool, confirmStage, current, cutPlayers, pickTeam, saveWeek, setKeeper, setStageMembers, startStage, type R } from "@/lib/squads/rules";
import { addByIds, loadPool, savePool, tell, tellStage, tellWeek, unavailableForWeek } from "@/lib/squads/server";

type Params = { params: Promise<{ id: string }> };
const PERMS = ["selection.manage", "team.roster", "team.edit"] as never[];

async function open(request: NextRequest, id: string) {
  const db = await getDatabase();
  const pool = await loadPool(db, id);
  if (!pool) return { response: NextResponse.json({ error: "Squad not found" }, { status: 404 }) };
  const perm = await requireAnyPermission(request, PERMS);
  if (perm.response) return { response: perm.response };
  const access = await requireResourceAccess(request, pool.scopeType, pool.scopeId);
  if (access.response) return { response: access.response };
  return { db, pool };
}

export async function GET(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("teams", "GET");
  if (denied) return denied;
  const o = await open(request, (await params).id);
  if ("response" in o && o.response) return o.response;
  const { db, pool } = o as { db: Awaited<ReturnType<typeof getDatabase>>; pool: NonNullable<Awaited<ReturnType<typeof loadPool>>> };
  const week = request.nextUrl.searchParams.get("week");
  // Who has marked themselves unavailable that weekend, so the board can set them aside.
  const unavailable = week ? Object.fromEntries(await unavailableForWeek(db, current(pool).memberIds, week)) : undefined;
  return NextResponse.json({ pool, ...(unavailable ? { unavailable } : {}) });
}

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const denied = await areaGuard("teams", "PATCH");
  if (denied) return denied;
  const o = await open(request, (await params).id);
  if ("response" in o && o.response) return o.response;
  const { db, pool } = o as { db: Awaited<ReturnType<typeof getDatabase>>; pool: NonNullable<Awaited<ReturnType<typeof loadPool>>> };
  const b = await request.json().catch(() => ({}));
  const now = new Date().toISOString();
  const ids = Array.isArray(b.memberIds) ? b.memberIds.map(String) : [];
  let r: R; let rejected: unknown[] = [];
  switch (b.action) {
    case "add": { const x = await addByIds(db, pool, ids); r = x.result; rejected = x.rejected; break; }
    case "keeper": r = setKeeper(pool, String(b.memberId ?? ""), b.keeper === true); break;
    case "cut": r = cutPlayers(pool, ids); break;
    case "confirm": r = confirmStage(pool, now); break;
    case "stage": r = startStage(pool, { name: String(b.name ?? ""), kind: b.kind === "final" ? "final" : "cut", maxSize: b.maxSize }); break;
    case "stage-members": r = setStageMembers(pool, ids); break;
    case "week": {
      const teams = Array.isArray(b.teams) ? b.teams.map((t: Record<string, unknown>) => ({ teamName: String(t.teamName ?? ""), teamId: t.teamId ? String(t.teamId) : undefined, memberIds: Array.isArray(t.memberIds) ? t.memberIds.map(String) : [], reserveIds: Array.isArray(t.reserveIds) ? t.reserveIds.map(String) : [] })) : [];
      const week = String(b.weekOf ?? "");
      const unavailable = new Set((await unavailableForWeek(db, current(pool).memberIds, week)).keys());
      r = saveWeek(pool, { weekOf: week, teams, maxTeam: b.maxTeam, maxReserves: b.maxReserves, name: b.name === true, unavailable, now });
      break;
    }
    case "pick": r = pickTeam(pool, { pickId: `pk-${randomUUID()}`, teamName: String(b.teamName ?? ""), teamId: b.teamId ? String(b.teamId) : undefined, weekOf: String(b.weekOf ?? ""), memberIds: ids, maxSize: b.maxSize, note: b.note ? String(b.note) : undefined, now }); break;
    case "close": r = closePool(pool); break;
    default: return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
  if (!r.ok) return NextResponse.json({ error: r.error, rejected }, { status: 400 });
  await savePool(db, r.pool);
  if (b.action === "confirm") await tellStage(db, r.pool, r.pool.stages.length - 1);
  if (b.action === "week" && b.name === true) await tellWeek(db, r.pool, r.pool.picks.filter((k) => k.weekOf === String(b.weekOf)));
  if (b.action === "pick") {
    const pk = r.pool.picks.find((x) => x.teamName.toLowerCase() === String(b.teamName).trim().toLowerCase() && x.weekOf === b.weekOf);
    if (pk) await tell(db, pk.memberIds, { key: `${pool.poolId}:${pk.weekOf}:${pk.teamName}`, title: `${pool.name}: team selected`, message: `You're picked for ${pk.teamName}, week of ${pk.weekOf}.` });
  }
  return NextResponse.json({ ok: true, pool: r.pool, rejected });
}
export const PATCH = auditedRoute(PATCH_handler);
