// Unified bulk-import endpoint for all entity types.
// POST { rows: Record<string, string>[] } → { imported, updated, skipped, errors }

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requireAuth } from "@/lib/auth/middleware";
import { applyRowScope } from "@/lib/bulk-import/helpers";
import {
  authorizeBulkImport,
  buildImportRuntimeContext,
} from "@/lib/bulk-import/bulkImportAccess";
import { dryRunDb } from "@/lib/bulk-import/dryRun";
import { isBulkImportEntity, runBulkImport } from "@/lib/bulk-import/runBulkImport";
import type { ImportRow } from "@/lib/bulk-import/types";

type Ctx = { params: Promise<{ entity: string }> };

async function POST_handler(req: NextRequest, ctx: Ctx) {
  const areaDenied = await areaGuard("members", "POST");
  if (areaDenied) return areaDenied;

  try {
    const { user, response: authRes } = await requireAuth(req);
    if (authRes) return authRes;

    const { entity: entityParam } = await ctx.params;
    if (!isBulkImportEntity(entityParam)) {
      return NextResponse.json({ error: `Unknown entity type: ${entityParam}` }, { status: 400 });
    }
    const entity = entityParam;

    const { response: gateRes } = await authorizeBulkImport(req, user, entity);
    if (gateRes) return gateRes;

    const body = (await req.json()) as { rows?: ImportRow[]; dryRun?: boolean };
    const rows = body.rows;
    const dryRun = body.dryRun === true;
    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: "No rows provided" }, { status: 400 });
    }

    const runtime = buildImportRuntimeContext(user);
    const scopedRows = applyRowScope(entity, rows, runtime);

    const client = await clientPromise;
    const db = client.db();

    // dryRun: look every row up and judge it as normal, but save nothing.
    const result = await runBulkImport(dryRun ? dryRunDb(db) : db, entity, scopedRows, runtime);
    return NextResponse.json({ ...result, dryRun });
  } catch (err: unknown) {
    console.error("Bulk import error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

export const POST = auditedRoute(POST_handler);
