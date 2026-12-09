// /api/admin/season-competitions/{id}/technical
//   GET                              → requirements, appointments, open positions, the pool of technical officials, who is keen
//   PUT  { requirements, participatingAssociationIds? } → which technical roles this competition needs (set when it is created)
//   POST { roleKey, memberId }       → appoint someone from the pool to a competition-wide role
//   DELETE ?appointmentId=           → remove an appointment
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { refreshAllocatedOfficials } from "@/lib/officiating/refreshAllocated";
import { loadTechRoles } from "@/lib/officiating/technicalRegister";
import { APPOINTMENTS_COL, TECH_INTEREST_COL, competitionPositions, matchPositions, participatingAssociations, technicalPool, validRequirements, type TechRequirement } from "@/lib/officiating/technicalPositions";

type Ctx = { params: Promise<{ seasonCompetitionId: string }> };
type Doc = Record<string, unknown>;

async function gate(request: NextRequest, ctx: Ctx) {
  const { seasonCompetitionId } = await ctx.params;
  const { user, response } = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures"]);
  if (response) return { res: response } as const;
  const db = (await clientPromise).db();
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId })) as Doc | null;
  if (!sc) return { res: NextResponse.json({ error: "Competition not found" }, { status: 404 }) } as const;
  const associationId = String(sc.owningAssociationId);
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return { res: scope.response } as const;
  return { seasonCompetitionId, associationId, sc, db, userId: String((user as { userId?: string }).userId ?? "") } as const;
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "GET");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const requirements = ((g.sc.technicalRequirements as TechRequirement[] | undefined) ?? []);
  const explicit = (g.sc.participatingAssociationIds as string[] | undefined) ?? [];
  const [roles, appointments, fixtures, associations] = await Promise.all([
    loadTechRoles(g.db, g.associationId),
    g.db.collection(APPOINTMENTS_COL).find({ seasonCompetitionId: g.seasonCompetitionId }, { projection: { _id: 0 } }).limit(500).toArray() as Promise<Doc[]>,
    g.db.collection("league_fixtures").find({ seasonCompetitionId: g.seasonCompetitionId, scheduledStart: { $gte: new Date().toISOString() } }, { projection: { fixtureId: 1, status: 1, umpires: 1, round: 1, scheduledStart: 1 } }).sort({ scheduledStart: 1 }).limit(500).toArray() as Promise<Doc[]>,
    participatingAssociations(g.db, { seasonCompetitionId: g.seasonCompetitionId, owningAssociationId: g.associationId, participatingAssociationIds: explicit }),
  ]);
  const pool = await technicalPool(g.db, associations);
  const interest = (await g.db.collection(TECH_INTEREST_COL).find({ seasonCompetitionId: g.seasonCompetitionId, withdrawnAt: null }, { projection: { _id: 0 } }).limit(1000).toArray()) as Doc[];
  const nameOf = new Map(pool.map((p) => [p.memberId, p.displayName]));
  const appts = appointments.map((a) => ({ ...a, displayName: (a.displayName as string) ?? nameOf.get(String(a.memberId)) ?? String(a.memberId) }));
  return NextResponse.json({
    roles, requirements, participatingAssociationIds: explicit, associations, pool, appointments: appts,
    positions: competitionPositions(requirements, appts as never),
    matchPositions: matchPositions(requirements, fixtures as never).slice(0, 200),
    interest: interest.map((i) => ({ roleKey: i.roleKey, memberId: i.memberId, name: nameOf.get(String(i.memberId)) ?? String(i.memberId), fixtureId: i.fixtureId ?? null })),
  });
}

async function PUT_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "PUT");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const body = (await request.json().catch(() => ({}))) as { requirements?: unknown; participatingAssociationIds?: unknown };
  const v = validRequirements(body.requirements, await loadTechRoles(g.db, g.associationId));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const also = Array.isArray(body.participatingAssociationIds) ? [...new Set(body.participatingAssociationIds.map((x) => String(x).trim()).filter(Boolean))].slice(0, 100) : undefined;
  await g.db.collection("season_competitions").updateOne({ seasonCompetitionId: g.seasonCompetitionId }, { $set: { technicalRequirements: v.value, ...(also ? { participatingAssociationIds: also } : {}), updatedAt: new Date().toISOString(), updatedBy: g.userId } });
  return NextResponse.json({ requirements: v.value });
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "POST");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const body = (await request.json().catch(() => ({}))) as { roleKey?: unknown; memberId?: unknown };
  const roleKey = String(body.roleKey ?? ""), memberId = String(body.memberId ?? "").trim();
  const reqs = (g.sc.technicalRequirements as TechRequirement[] | undefined) ?? [];
  if (!reqs.some((r) => r.scope === "competition" && r.roleKey === roleKey)) return NextResponse.json({ error: "This competition does not need that role." }, { status: 400 });
  const assocs = await participatingAssociations(g.db, { seasonCompetitionId: g.seasonCompetitionId, owningAssociationId: g.associationId, participatingAssociationIds: (g.sc.participatingAssociationIds as string[] | undefined) ?? [] });
  const person = (await technicalPool(g.db, assocs, roleKey)).find((p) => p.memberId === memberId);
  if (!person) return NextResponse.json({ error: "That person is not on a participating association's technical register for this role." }, { status: 400 });
  const existing = await g.db.collection(APPOINTMENTS_COL).findOne({ seasonCompetitionId: g.seasonCompetitionId, roleKey, memberId, status: { $ne: "declined" } });
  if (existing) return NextResponse.json({ error: "They already hold that role here." }, { status: 409 });
  const now = new Date().toISOString();
  await g.db.collection(APPOINTMENTS_COL).insertOne({ appointmentId: `cta-${randomUUID()}`, seasonCompetitionId: g.seasonCompetitionId, owningAssociationId: g.associationId, roleKey, memberId, displayName: person.displayName, memberAssociationId: person.associationId, status: "assigned", dateAllocated: now, createdBy: g.userId });
  await refreshAllocatedOfficials(g.db, [memberId]); // the appointment reaches them now, not at the next hourly refresh
  return NextResponse.json({ ok: true }, { status: 201 });
}

async function DELETE_handler(request: NextRequest, ctx: Ctx) {
  const denied = await areaGuard("fixtures", "DELETE");
  if (denied) return denied;
  const g = await gate(request, ctx);
  if ("res" in g) return g.res;
  const appointmentId = (request.nextUrl.searchParams.get("appointmentId") ?? "").trim();
  if (!appointmentId) return NextResponse.json({ error: "appointmentId is required." }, { status: 400 });
  const r = await g.db.collection(APPOINTMENTS_COL).deleteOne({ seasonCompetitionId: g.seasonCompetitionId, appointmentId });
  if (!r.deletedCount) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export const PUT = auditedRoute(PUT_handler);
export const POST = auditedRoute(POST_handler);
export const DELETE = auditedRoute(DELETE_handler);
