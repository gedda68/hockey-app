// GET/PUT /api/admin/associations/[associationId]/ad-rules
// Kinds of sponsor this association keeps off the sponsor bars at and beneath it.

import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { cleanBlocked, CATEGORY_LABELS } from "@/lib/sponsors/adRules";

type Params = { params: Promise<{ associationId: string }> };
const Body = z.object({ blockedCategories: z.array(z.enum(["alcohol", "gambling", "tobacco", "vaping"])).max(4) });

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("settings", "GET");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "association.settings");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const db = (await clientPromise).db(dbName());
  const a = await db.collection("associations").findOne({ associationId }, { projection: { name: 1, adRules: 1 } });
  if (!a) return NextResponse.json({ error: "Association not found" }, { status: 404 });
  return NextResponse.json({ name: String(a.name ?? ""), blockedCategories: cleanBlocked(a.adRules?.blockedCategories), labels: CATEGORY_LABELS });
}

async function PUT_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("settings", "PUT");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "association.settings");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose from alcohol, gambling, tobacco and vaping" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const blockedCategories = cleanBlocked(parsed.data.blockedCategories);
  const r = await db.collection("associations").updateOne({ associationId }, { $set: { adRules: { blockedCategories }, updatedAt: new Date() } });
  if (!r.matchedCount) return NextResponse.json({ error: "Association not found" }, { status: 404 });
  return NextResponse.json({ blockedCategories });
}

export const PUT = auditedRoute(PUT_handler);
