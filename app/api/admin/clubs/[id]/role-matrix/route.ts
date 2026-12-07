// /api/admin/clubs/{clubOrAssociationId}/role-matrix
//   GET    the organisation's roles with the access code for every area (standard list + its own changes)
//   POST   one change: { action: "setAccess" | "retire" | "restore" | "reset" | "remove", roleKey, access? }
//                      or { action: "add", name, category?, level?, scope?, blueCardRequired?, copyFrom? }
// Changing who can do what needs Admin on Users & Roles, so only the people who assign roles can change the matrix.
import { NextRequest, NextResponse } from "next/server";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { getDatabase } from "@/lib/mongodb";
import { AREAS, orgRoles, rolesForOrg, type OrgType } from "@/lib/access/matrix";
import { changeOrgMatrix, ensureOrgRoles, loadOrgMatrix, saveOrgMatrix, type RoleChange } from "@/lib/access/orgMatrix";

type Ctx = { params: Promise<{ id: string }> };

async function scope(request: NextRequest, ctx: Ctx, method: string) {
  const denied = await areaGuard("roles", method, method === "GET" ? { need: "R" } : { need: "A" });
  if (denied) return { res: denied } as const;
  const key = decodeURIComponent((await ctx.params).id).trim();
  const db = await getDatabase();
  const club = (await db.collection("clubs").findOne({ $or: [{ id: key }, { slug: key }] }, { projection: { id: 1 } })) as { id?: string } | null;
  let orgId = club?.id;
  let orgType: OrgType = "club";
  if (!orgId) {
    const a = (await db.collection("associations").findOne({ $or: [{ associationId: key }, { id: key }, { slug: key }] }, { projection: { associationId: 1, id: 1 } })) as { associationId?: string; id?: string } | null;
    orgId = a?.associationId ?? a?.id;
    orgType = "association";
  }
  if (!orgId) return { res: NextResponse.json({ error: "Club or association not found" }, { status: 404 }) } as const;
  const access = await requireResourceAccess(request, orgType, orgId);
  if (access.response) return { res: access.response } as const;
  return { db, orgType, orgId } as const;
}

async function payload(db: Awaited<ReturnType<typeof getDatabase>>, orgType: OrgType, orgId: string) {
  await ensureOrgRoles(db, orgType, orgId, true);
  const doc = await loadOrgMatrix(db, orgType, orgId);
  const standard = new Map(rolesForOrg(orgType).map((r) => [r.key, r]));
  const roles = orgRoles(orgType, orgId).map((r) => {
    const base = standard.get(r.key);
    const changed = base ? Object.keys(r.access).filter((a) => r.access[a] !== base.access[a]) : [];
    return { key: r.key, name: r.name, category: r.category, level: r.level, scope: r.scope, blueCardRequired: r.blueCardRequired, access: r.access, custom: !!r.custom, retired: !!r.retired, changedAreas: changed, details: r.details ?? {}, scopeChanged: !!base && r.scope !== base.scope };
  });
  return { orgType, orgId, areas: AREAS[orgType], roles, edited: Object.keys(doc.edits).length + doc.custom.length };
}

export async function GET(request: NextRequest, ctx: Ctx) {
  const s = await scope(request, ctx, "GET");
  if ("res" in s) return s.res;
  return NextResponse.json(await payload(s.db, s.orgType, s.orgId));
}

async function POST_handler(request: NextRequest, ctx: Ctx) {
  const areaDenied = await areaGuard("settings", "POST");
  if (areaDenied) return areaDenied;

  const s = await scope(request, ctx, "POST");
  if ("res" in s) return s.res;
  const body = (await request.json().catch(() => null)) as RoleChange | null;
  if (!body || typeof body !== "object" || typeof (body as { action?: unknown }).action !== "string") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const doc = await loadOrgMatrix(s.db, s.orgType, s.orgId);
  const r = changeOrgMatrix(s.orgType, s.orgId, doc, body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  await saveOrgMatrix(s.db, r.doc);
  return NextResponse.json(await payload(s.db, s.orgType, s.orgId));
}

export const POST = auditedRoute(POST_handler);
