// GET /api/admin/accounts/events — the sign-in and account activity log, for reporting. Administrators see
// events about people in their own organisation and below; a super admin sees everything.
// Filters: type, q (name/username), from, to (ISO dates), limit (max 1000). ?format=csv downloads a CSV.
import { auditedExport } from "@/lib/audit/auditedExport";
import type { Document } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { clubIdsInScope, requireAccountAdmin } from "@/lib/auth/accountServer";
import { associationChain } from "@/lib/auth/accountRules";
import { escapeRegex } from "@/lib/utils/regex";

export const dynamic = "force-dynamic";

const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

async function GET_handler(request: NextRequest) {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  const sp = request.nextUrl.searchParams;
  const filter: Document = {};
  const and: Document[] = [];

  const type = sp.get("type");
  if (type) filter.type = { $in: type.split(",").slice(0, 20) };
  const q = (sp.get("q") ?? "").trim();
  if (q) {
    const re = { $regex: escapeRegex(q), $options: "i" };
    and.push({ $or: [{ "actor.username": re }, { "actor.name": re }, { "target.username": re }, { "target.name": re }] });
  }
  const from = sp.get("from"), to = sp.get("to");
  if (from || to) filter.at = { ...(from ? { $gte: new Date(from) } : {}), ...(to ? { $lte: new Date(to + "T23:59:59.999Z") } : {}) };

  // Scope: events about people inside the administrator's organisation.
  const clubs = clubIdsInScope(ctx.tree, ctx.actor);
  if (clubs) {
    const assocs = ctx.actor.associationId
      ? Object.keys(ctx.tree.associationParent).filter((a) => associationChain(ctx.tree, a).includes(ctx.actor.associationId!))
      : [];
    const clubList = [...clubs];
    and.push({ $or: [
      { "actor.clubId": { $in: clubList } }, { "target.clubId": { $in: clubList } },
      ...(assocs.length ? [{ "actor.associationId": { $in: assocs }, "actor.clubId": null }, { "target.associationId": { $in: assocs }, "target.clubId": null }] : []),
    ] });
  }
  if (and.length) filter.$and = and;

  const limit = Math.min(1000, Math.max(1, Number(sp.get("limit") ?? 200) || 200));
  const events = await db.collection("auth_events").find(filter).sort({ at: -1 }).limit(limit).toArray();

  if (sp.get("format") === "csv") {
    const head = "time,type,username,name,role,roles,club,association,target_username,target_name,ip,detail";
    const lines = events.map((e) => [
      new Date(e.at).toISOString(), e.type, e.actor?.username, e.actor?.name, e.actor?.role, (e.actor?.roles ?? []).join(" | "),
      e.actor?.clubId, e.actor?.associationId, e.target?.username, e.target?.name, e.ip, JSON.stringify(e.detail ?? {}),
    ].map(csvCell).join(","));
    return new NextResponse([head, ...lines].join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="auth-events.csv"' } });
  }
  return NextResponse.json({ events: events.map((e) => ({ ...e, _id: undefined })) });
}

export const GET = auditedExport(GET_handler, { report: "sign-in-activity", label: "Sign-in and account activity", level: "personal" });
