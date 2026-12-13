// lib/audit/auditedExport.ts
// Wraps a download route (report, spreadsheet, data export) so each successful download is written to the export log:
// who, when, which report, from which organisation, the filters used, the size and how sensitive it is. The file itself is never
// stored, and logging can never change or fail the download.
//
//   async function GET_impl(request: NextRequest, ctx: Ctx) { ... }
//   export const GET = auditedExport(GET_impl, { report: "committee-report", label: "Committee report", level: "counts" });
import { randomUUID } from "node:crypto";
import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requestMeta } from "@/lib/auth/authEvents";
import { owningOrg, routePattern } from "@/lib/audit/auditedRoute";
import { EXPORT_LOG, classifyDownload, sanitiseFilters, type ExportEntry, type Level } from "@/lib/audit/exportLog";

type Params = Record<string, string | string[]>;
export interface ExportInfo {
  report: string; label: string; level: Level;
}
export interface ExportOptions {
  /** A fixed name, or one worked out from the request (an insight report is named by its kind). */
  report: string | ((params: Params, sp: URLSearchParams) => string);
  label: string | ((params: Params, sp: URLSearchParams) => string);
  level: Level | ((params: Params, sp: URLSearchParams) => Level);
}

const MEASURE_LIMIT = 25_000_000;
let indexed = false;

export function auditedExport<A extends unknown[], R extends Response | undefined>(handler: (...args: A) => Promise<R>, opts: ExportOptions): (...args: A) => Promise<R> {
  return async (...args: A) => {
    const res = await handler(...args);
    try {
      const req = args[0] as unknown as Request | undefined;
      if (!req || !res || res.status >= 400) return res;
      const kind = classifyDownload(res.headers);
      if (!kind) return res;
      const ctx = args[1] as { params?: Promise<Params> | Params } | undefined;
      const params = (ctx?.params ? await ctx.params : {}) as Params;
      const url = new URL(req.url);
      const pick = <T,>(v: T | ((p: Params, s: URLSearchParams) => T)) => (typeof v === "function" ? (v as (p: Params, s: URLSearchParams) => T)(params, url.searchParams) : v);
      let bytes = Number(res.headers.get("content-length")) || undefined;
      let rows: number | undefined;
      if (kind.format === "csv" || bytes === undefined) {
        try {
          const copy = res.clone();
          if (kind.format === "csv") { const t = await copy.text(); bytes = new TextEncoder().encode(t).length; rows = Math.max(0, t.split("\n").length - 1); }
          else if (!bytes) { bytes = (await copy.arrayBuffer()).byteLength; }
        } catch { /* body can't be measured: log without a size */ }
      }
      if (bytes && bytes > MEASURE_LIMIT) rows = undefined;
      const session = await getSession().catch(() => null);
      const base = owningOrg(params, null, url.searchParams);
      const sid = typeof params.scopeId === "string" ? decodeURIComponent(params.scopeId) : undefined;
      const org = sid && params.scopeType === "club" ? { ...base, clubId: base.clubId ?? sid } : sid && params.scopeType === "association" ? { ...base, associationId: base.associationId ?? sid } : base;
      const meta = requestMeta(req as never);
      const entry: ExportEntry = {
        exportId: `ex-${randomUUID()}`, at: new Date().toISOString(),
        userId: session?.userId ?? "anonymous", userEmail: session?.email, userName: session?.name, role: session?.role,
        ...(session && (session.associationId || session.clubId) ? { actorScope: { ...(session.associationId ? { associationId: session.associationId } : {}), ...(session.clubId ? { clubId: session.clubId } : {}) } } : {}),
        ...(org.clubId || org.associationId ? { scope: org } : {}),
        report: pick(opts.report), reportLabel: pick(opts.label), level: pick(opts.level), format: kind.format, filename: kind.filename, bytes, rows,
        filters: sanitiseFilters(url.searchParams), path: routePattern(url.pathname, params), ip: meta.ip, userAgent: meta.userAgent,
      };
      const db = (await clientPromise).db(dbName());
      if (!indexed) {
        indexed = true;
        await Promise.all([{ at: -1 }, { userId: 1, at: -1 }, { "scope.associationId": 1, at: -1 }, { "actorScope.associationId": 1, at: -1 }, { report: 1, at: -1 }].map((k) => db.collection(EXPORT_LOG).createIndex(k as never).catch(() => undefined)));
      }
      await db.collection(EXPORT_LOG).insertOne({ ...entry });
    } catch (e) {
      console.error("auditedExport: logging failed", e);
    }
    return res;
  };
}
