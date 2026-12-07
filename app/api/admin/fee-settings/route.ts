/** GET/PUT /api/admin/fee-settings → payment terms (days until a fee is overdue) and the family-discount rules for the club. */

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { treasurerContext } from "@/lib/fees/treasurer";
import { loadSettings, saveSettings } from "@/lib/fees/service";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = await treasurerContext(request, "GET");
  if (!t.ok) return t.res;
  if (!t.ctx.clubId) return NextResponse.json({ error: "Settings belong to a club" }, { status: 400 });
  return NextResponse.json(await loadSettings(t.ctx.db, t.ctx.clubId));
}

async function PUT_handler(request: NextRequest): Promise<NextResponse> {
  const areaDenied = await areaGuard("fees", "PUT");
  if (areaDenied) return areaDenied;

  const t = await treasurerContext(request, "PUT");
  if (!t.ok) return t.res;
  if (!t.ctx.clubId) return NextResponse.json({ error: "Settings belong to a club" }, { status: 400 });
  const b = await request.json().catch(() => ({}));
  return NextResponse.json(await saveSettings(t.ctx.db, t.ctx.clubId, b));
}

export const PUT = auditedRoute(PUT_handler);
