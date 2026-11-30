// lib/audit/auditedRoute.ts
// Wraps a mutating route handler so every successful change is traceable: who (account, role, their
// association/club), what (method + route, which record), where (the organisation in the route) and
// which fields were sent. Never the values, so no personal data lands in the log.
//
//   async function POST_impl(request: NextRequest, ctx: Ctx) { ... }
//   export const POST = auditedRoute(POST_impl);
//
// Logging happens after the handler and can never change or fail the response.

import { getSession } from "@/lib/auth/session";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";


const ID_PARAM_HINT = /(id|slug|token|key)$/i;

/** Route pattern with each dynamic value replaced by its param name: /api/admin/clubs/c1 -> /api/admin/clubs/[id]. */
export function routePattern(pathname: string, params: Record<string, string | string[]>): string {
  let out = pathname;
  for (const [k, v] of Object.entries(params)) {
    const val = Array.isArray(v) ? v.join("/") : v;
    if (!val) continue;
    out = out.split("/").map((seg) => (decodeURIComponent(seg) === val || seg === val ? `[${k}]` : seg)).join("/");
  }
  return out;
}

/** First meaningful path segment after /api (and /admin): the kind of thing being changed. */
export function entityTypeOf(pattern: string): string {
  const segs = pattern.split("/").filter(Boolean).slice(1); // drop "api"
  const rest = segs[0] === "admin" ? segs.slice(1) : segs;
  return rest.find((s) => !s.startsWith("[")) ?? "unknown";
}

const ORG_ID = /^[\w.:-]{1,80}$/;
const text = (v: unknown): string | undefined => (typeof v === "string" && ORG_ID.test(v.trim()) ? v.trim() : undefined);

/**
 * The organisation a change belongs to. Taken from the route first, then from the request body and
 * query string, so routes that don't carry the club or association in their address are still filed
 * under the right organisation in the change history.
 */
export function owningOrg(params: Record<string, string | string[]>, body: unknown, query: URLSearchParams): { clubId?: string; associationId?: string } {
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const clubId = text(params.clubId) ?? text(b.clubId) ?? text(query.get("clubId"));
  const associationId = text(params.associationId) ?? text(b.associationId) ?? text(b.owningAssociationId) ?? text(query.get("associationId"));
  return { ...(clubId ? { clubId } : {}), ...(associationId ? { associationId } : {}) };
}

function sentFields(body: unknown): string[] {
  if (!body || typeof body !== "object" || Array.isArray(body)) return [];
  return Object.keys(body as object).slice(0, 40);
}

function actionOf(body: unknown): string | undefined {
  const a = body && typeof body === "object" ? (body as Record<string, unknown>).action : undefined;
  return typeof a === "string" && /^[\w.-]{1,40}$/.test(a) ? a : undefined;
}

// R may include undefined: a few handlers return a narrowed union the compiler cannot prove is a Response.
export function auditedRoute<A extends unknown[], R extends Response | undefined>(handler: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args: A) => {
    const req = args[0] as unknown as Request | undefined;
    let body: unknown;
    try {
      const ct = req?.headers?.get?.("content-type") ?? "";
      if (req && typeof req.clone === "function" && ct.includes("application/json")) {
        body = await req.clone().json();
      }
    } catch { /* unreadable or empty body: log without fields */ }

    const res = await handler(...args);

    try {
      if (!req || !res || res.status >= 400) return res;
      const ctx = args[1] as { params?: Promise<Record<string, string | string[]>> | Record<string, string | string[]> } | undefined;
      const params = (ctx?.params ? await ctx.params : {}) as Record<string, string | string[]>;
      const pathname = new URL(req.url).pathname;
      const pattern = routePattern(pathname, params);
      const idKey = Object.keys(params).reverse().find((k) => ID_PARAM_HINT.test(k)) ?? Object.keys(params).pop();
      const idVal = idKey ? params[idKey] : undefined;
      const session = await getSession().catch(() => null);
      const org = owningOrg(params, body, new URL(req.url).searchParams);
      const action = actionOf(body);
      await logPlatformAudit({
        userId: session?.userId ?? "anonymous",
        userEmail: session?.email,
        category: "change",
        action: `${req.method} ${pattern}${action ? ` (${action})` : ""}`,
        resourceType: entityTypeOf(pattern),
        resourceId: Array.isArray(idVal) ? idVal.join("/") : (idVal ?? ""),
        summary: `${req.method} ${pattern}${action ? ` (${action})` : ""} by ${session?.email ?? "unknown"}`,
        metadata: { status: res.status, fields: sentFields(body), path: pathname },
        ...(org.clubId || org.associationId ? { scope: org } : {}),
        ...(session
          ? { actorScope: { role: session.role, ...(session.clubId ? { clubId: session.clubId } : {}), ...(session.associationId ? { associationId: session.associationId } : {}) } }
          : {}),
      });
    } catch (e) {
      console.error("auditedRoute: logging failed", e);
    }
    return res;
  };
}
