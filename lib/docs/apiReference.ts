// lib/docs/apiReference.ts
// Builds the API reference from the route files themselves, so it cannot drift from the code.
// Pure: takes route sources in, gives markdown and an OpenAPI document out. scripts/generate-api-docs.ts does the file reading.

export const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type Method = (typeof METHODS)[number];

export type Endpoint = {
  /** URL path with {params}, e.g. /api/admin/clubs/{id}/support */
  path: string;
  methods: Method[];
  /** First comment block at the top of the file, cleaned up. */
  description: string;
  /** Who may call it, worked out from the guards the file uses. */
  access: string[];
  permissions: string[];
  /** Areas of the access matrix, e.g. "members PUT". */
  areas: string[];
  /** Scope checks (club, association...) the route makes. */
  scopes: string[];
  audited: boolean;
  pathParams: string[];
  queryParams: string[];
  bodySchemas: string[];
  file: string;
};

const uniq = <T,>(a: T[]) => [...new Set(a)];

/** app/api/admin/clubs/[id]/support/route.ts -> /api/admin/clubs/{id}/support */
export function pathFromFile(file: string): string {
  const rel = file.replace(/\\/g, "/").replace(/^.*?app\/api/, "").replace(/\/route\.ts$/, "");
  return "/api" + rel.replace(/\[\.\.\.([^\]]+)\]/g, "{$1}").replace(/\[\[\.\.\.([^\]]+)\]\]/g, "{$1}").replace(/\[([^\]]+)\]/g, "{$1}");
}

function headerComment(src: string): string {
  const s = src.replace(/^\s*(?:"use (?:server|client)";?\s*)?/, "");
  let text = "";
  const block = s.match(/^\s*\/\*\*?([\s\S]*?)\*\//);
  if (block) text = block[1].split("\n").map((l) => l.replace(/^\s*\*\s?/, "")).join("\n");
  else {
    const lines: string[] = [];
    for (const l of s.split("\n")) {
      const m = l.match(/^\s*\/\/\s?(.*)$/);
      if (m) lines.push(m[1]); else if (lines.length || l.trim()) break;
    }
    text = lines.join("\n");
  }
  return text.replace(/\n{3,}/g, "\n\n").replace(/^\s*(?:lib|app)\/[\w./\[\]-]+\.ts\s*\n?/, "").trim().slice(0, 900);
}

export function parseRoute(src: string, file: string): Endpoint {
  const methods = uniq(
    [...src.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g), ...src.matchAll(/export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1] as Method),
  ).sort((a, b) => METHODS.indexOf(a) - METHODS.indexOf(b));

  const permissions = uniq([...src.matchAll(/require(?:Any)?Permission\(\s*\w+\s*,\s*(\[[^\]]*\]|"[^"]+")/g)].flatMap((m) => [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1])));
  const areas = uniq([...src.matchAll(/areaGuard\(\s*"([\w-]+)"\s*,\s*"([A-Z]+)"/g)].map((m) => `${m[1]} ${m[2]}`));
  const scopes = uniq([...src.matchAll(/requireResourceAccess\(\s*\w+\s*,\s*"(\w+)"/g)].map((m) => m[1]));
  const access: string[] = [];
  if (/CRON_SECRET/.test(src)) access.push("Cron secret (CRON_SECRET)");
  if (/guardClubRoute\(|requirePermission\(|requireAnyPermission\(|areaGuard\(|scopeGuard\(|requireResourceAccess\(|canViewReports\(/.test(src)) access.push("Signed-in staff with the permission or area below");
  else if (/requireAuth\(/.test(src)) access.push("Any signed-in user");
  if (/resolveSessionMemberId|session\??\.memberId/.test(src) && !access.length) access.push("Signed-in member (own data)");
  else if (/getSession\(/.test(src) && !access.length) access.push("Signed-in user");
  if (!access.length && /process\.env\.\w*(TOKEN|SECRET|SIGNING|WEBHOOK)\w*|constructEvent\(|x-signature|timingSafeEqual/i.test(src)) access.push("Shared secret or signed request (own check)");
  if (!access.length) access.push("Public (no sign-in)");

  const queryParams = uniq([...src.matchAll(/(?:searchParams|\bsp|\bparams)\.get\(\s*["']([\w-]+)["']\s*\)/g)].map((m) => m[1]));
  const pathParams = [...pathFromFile(file).matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  const bodySchemas = uniq([...src.matchAll(/\b([A-Z]\w*Schema)\.(?:safe)?[pP]arse\(/g)].map((m) => m[1]));

  return { path: pathFromFile(file), methods, description: headerComment(src), access: uniq(access), permissions, areas, scopes, audited: /auditedRoute\(/.test(src), pathParams, queryParams, bodySchemas, file: file.replace(/\\/g, "/") };
}

export type Group = { id: string; title: string; endpoints: Endpoint[] };

/** admin/<x> splits by x; everything else by its first segment. */
export function groupOf(e: Endpoint): string {
  const seg = e.path.split("/").filter(Boolean).slice(1);
  if (seg[0] === "admin" && seg[1]) return `admin-${seg[1].replace(/[{}]/g, "")}`;
  return (seg[0] ?? "root").replace(/[{}]/g, "");
}

export function buildGroups(endpoints: Endpoint[]): Group[] {
  const by = new Map<string, Endpoint[]>();
  for (const e of endpoints) { const g = groupOf(e); by.set(g, [...(by.get(g) ?? []), e]); }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, eps]) => ({ id, title: id.replace(/-/g, " / "), endpoints: eps.sort((a, b) => a.path.localeCompare(b.path)) }));
}

const esc = (s: string) => s.replace(/\|/g, "\\|");

export function renderGroup(g: Group): string {
  const out = [`# API: ${g.title}`, "", `${g.endpoints.length} endpoint${g.endpoints.length === 1 ? "" : "s"}. Generated from the route files by \`npm run docs:api\`; don't edit by hand. See [the overview](README.md) for how access and errors work.`, ""];
  for (const e of g.endpoints) {
    out.push(`## \`${e.methods.join(" | ") || "—"}\` ${e.path}`, "");
    if (e.description) out.push(e.description.split("\n").map((l) => `> ${l}`.trimEnd()).join("\n"), "");
    out.push("| | |", "|---|---|", `| Access | ${esc(e.access.join("; "))} |`);
    if (e.permissions.length) out.push(`| Permissions | ${e.permissions.map((p) => `\`${p}\``).join(", ")} |`);
    if (e.areas.length) out.push(`| Access-matrix area | ${e.areas.map((p) => `\`${p}\``).join(", ")} |`);
    if (e.scopes.length) out.push(`| Scope check | ${e.scopes.join(", ")} must be within the caller's reach |`);
    if (e.pathParams.length) out.push(`| Path parameters | ${e.pathParams.map((p) => `\`${p}\``).join(", ")} |`);
    if (e.queryParams.length) out.push(`| Query parameters | ${e.queryParams.map((p) => `\`${p}\``).join(", ")} |`);
    if (e.bodySchemas.length) out.push(`| Body validated by | ${e.bodySchemas.map((p) => `\`${p}\``).join(", ")} |`);
    if (e.methods.some((m) => m !== "GET")) out.push(`| Audit log | ${e.audited ? "Yes, writes are recorded" : "No"} |`);
    out.push(`| Source | \`${e.file}\` |`, "");
  }
  return out.join("\n");
}

export function renderIndex(groups: Group[]): string {
  const total = groups.reduce((n, g) => n + g.endpoints.length, 0);
  return [
    "# API reference",
    "",
    `The app exposes ${total} route files under \`/api\`. This reference is generated from them by \`npm run docs:api\`, and a test fails if it is out of date, so it always matches the code. The same information as an OpenAPI 3 file is in [openapi.json](openapi.json).`,
    "",
    "## How the API works",
    "",
    "- **Sign-in.** Browsers sign in through the app and carry a session cookie. There are no API keys for people. Scheduled jobs under `/api/cron/*` use the `CRON_SECRET` (as a `Bearer` token or `?secret=`). Ingest endpoints such as match feeds use their own token (see the operations guide).",
    "- **Access has up to four layers, and the endpoint pages list the ones that apply.** (1) A **permission** such as `club.view`, from the person's role. (2) An **area** of the access matrix such as `members PUT`: a read or write level an association grants per role. (3) A **scope** check: the club, association or team in the URL must be inside what the person is allowed to reach, so an association only ever sees its own data. (4) Child safety rules that apply everywhere: children's details are never returned to the public, and public search returns public records only.",
    "- **Errors.** JSON `{ \"error\": \"message\" }` with a status: 400 for a bad request (some add `details`), 401 not signed in, 403 not allowed, 404 not found, 409 conflict, 503 not configured.",
    "- **Audit.** Writes marked \"Audit log: Yes\" are recorded in `platform_audit_log` with who, what, and the organisation. A test fails if a new write route is neither audited nor on the exceptions list.",
    "- **Dates and money.** Dates are ISO 8601 strings (UTC). Money is whole cents. Local times shown to people use the association's time zone.",
    "- **Own checks.** Routes marked \"Shared secret or signed request\" (webhooks, match-feed ingest) verify the caller themselves instead of using a session.",
    "- **Public data.** Routes marked \"Public (no sign-in)\" only return what is public by design (published fixtures, ladders, news, public player pages).",
    "",
    "## Contents",
    "",
    "| Group | Endpoints |",
    "|---|---|",
    ...groups.map((g) => `| [${g.title}](${g.id}.md) | ${g.endpoints.length} |`),
    "",
  ].join("\n");
}

const TAG = (e: Endpoint) => groupOf(e);

export function renderOpenApi(endpoints: Endpoint[]): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of [...endpoints].sort((a, b) => a.path.localeCompare(b.path))) {
    const item = (paths[e.path] ??= {});
    for (const m of e.methods) {
      const params = [
        ...e.pathParams.map((name) => ({ name, in: "path", required: true, schema: { type: "string" } })),
        ...(m === "GET" ? e.queryParams.map((name) => ({ name, in: "query", required: false, schema: { type: "string" } })) : []),
      ];
      const cron = e.access.some((a) => a.startsWith("Cron") || a.startsWith("Shared secret"));
      const publicRoute = e.access.some((a) => a.startsWith("Public"));
      item[m.toLowerCase()] = {
        tags: [TAG(e)],
        summary: (e.description.split("\n").find((l) => l.trim()) ?? e.path).replace(/^(GET|POST|PUT|PATCH|DELETE)\s+\/\S+\s*[-—:]?\s*/, "").slice(0, 160) || e.path,
        description: e.description || undefined,
        parameters: params.length ? params : undefined,
        security: publicRoute ? [] : cron ? [{ cronSecret: [] }] : [{ sessionCookie: [] }],
        "x-permissions": e.permissions.length ? e.permissions : undefined,
        "x-areas": e.areas.length ? e.areas : undefined,
        "x-scopes": e.scopes.length ? e.scopes : undefined,
        "x-audited": m !== "GET" ? e.audited : undefined,
        "x-body-schemas": e.bodySchemas.length && m !== "GET" ? e.bodySchemas : undefined,
        responses: { "200": { description: "OK" }, "400": { description: "Bad request" }, "401": { description: "Not signed in" }, "403": { description: "Not allowed" } },
      };
    }
  }
  return {
    openapi: "3.0.3",
    info: { title: "Hockey App API", version: "1.0.0", description: "Generated from the route files. See docs/api/README.md for how access, errors and audit work." },
    servers: [{ url: "/" }],
    components: { securitySchemes: { sessionCookie: { type: "apiKey", in: "cookie", name: "__Host-session" }, cronSecret: { type: "http", scheme: "bearer" } } },
    paths,
  };
}
