// GET/PUT /api/admin/associations/[associationId]/news-flowdown
// What of this association's news flows down to the clubs and associations beneath it.

import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { FLOWDOWN_MODES, normaliseMode } from "@/lib/news/flowdownRules";

type Params = { params: Promise<{ associationId: string }> };
const Body = z.object({ mode: z.enum(["all", "marked", "off"]) });

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("settings", "GET");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "association.settings");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const db = (await clientPromise).db(dbName());
  const a = await db.collection("associations").findOne({ associationId }, { projection: { name: 1, newsFlowdown: 1 } });
  if (!a) return NextResponse.json({ error: "Association not found" }, { status: 404 });
  return NextResponse.json({ name: String(a.name ?? ""), mode: normaliseMode((a.newsFlowdown as { mode?: unknown } | undefined)?.mode), modes: FLOWDOWN_MODES });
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
  if (!parsed.success) return NextResponse.json({ error: "Choose all, marked or off" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const r = await db.collection("associations").updateOne({ associationId }, { $set: { newsFlowdown: { mode: parsed.data.mode }, updatedAt: new Date() } });
  if (!r.matchedCount) return NextResponse.json({ error: "Association not found" }, { status: 404 });
  return NextResponse.json({ mode: parsed.data.mode });
}

export const PUT = auditedRoute(PUT_handler);
