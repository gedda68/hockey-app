import { describe, expect, it } from "vitest";
import { buildFiles } from "@/scripts/generate-api-docs";
import fs from "node:fs";
import path from "node:path";
import { groupOf, parseRoute, pathFromFile, renderOpenApi } from "@/lib/docs/apiReference";

describe("API reference", () => {
  it("turns route files into URL paths", () => {
    expect(pathFromFile("app/api/admin/clubs/[id]/support/route.ts")).toBe("/api/admin/clubs/{id}/support");
    expect(pathFromFile("app/api/auth/[...nextauth]/route.ts")).toBe("/api/auth/{nextauth}");
    expect(pathFromFile("app/api/health/route.ts")).toBe("/api/health");
  });

  it("reads methods, access, params and the header comment from a route", () => {
    const src = `// GET /api/x/{id}\n// Does a thing.\nimport a from "b";\nexport async function GET(req) { requirePermission(req, "club.view"); areaGuard("settings", "GET"); requireResourceAccess(req, "club", id); sp.get("page"); }\nasync function POST_handler() { BodySchema.parse(x); }\nexport const POST = auditedRoute(POST_handler);`;
    const e = parseRoute(src, "app/api/x/[id]/route.ts");
    expect(e.methods).toEqual(["GET", "POST"]);
    expect(e.permissions).toEqual(["club.view"]);
    expect(e.areas).toEqual(["settings GET"]);
    expect(e.scopes).toEqual(["club"]);
    expect(e.queryParams).toEqual(["page"]);
    expect(e.pathParams).toEqual(["id"]);
    expect(e.bodySchemas).toEqual(["BodySchema"]);
    expect(e.audited).toBe(true);
    expect(e.description).toContain("Does a thing.");
    expect(groupOf(e)).toBe("x");
  });

  it("labels cron, webhook and public routes differently from staff routes", () => {
    expect(parseRoute(`export async function GET() { process.env.CRON_SECRET }`, "app/api/cron/a/route.ts").access[0]).toMatch(/Cron/);
    expect(parseRoute(`export async function POST() { process.env.MATCH_INGEST_TOKEN }`, "app/api/m/route.ts").access[0]).toMatch(/Shared secret/);
    expect(parseRoute(`export async function GET() { return 1 }`, "app/api/news/route.ts").access[0]).toMatch(/Public/);
  });

  it("marks public routes as needing no security in OpenAPI", () => {
    const doc = renderOpenApi([parseRoute(`export async function GET() {}`, "app/api/news/route.ts")]) as { paths: Record<string, Record<string, { security: unknown[] }>> };
    expect(doc.paths["/api/news"].get.security).toEqual([]);
  });

  it("is up to date with the route files (run npm run docs:api to refresh)", () => {
    const dir = path.join(process.cwd(), "docs", "api");
    const files = buildFiles();
    const read = (n: string) => fs.readFileSync(path.join(dir, n), "utf8").replace(/\r\n/g, "\n"); // Windows checkouts may use CRLF
    const stale = Object.entries(files).filter(([n, c]) => !fs.existsSync(path.join(dir, n)) || read(n) !== c).map(([n]) => n);
    expect(stale, "docs/api is out of date; run: npm run docs:api").toEqual([]);
    expect(fs.readdirSync(dir).filter((f) => !(f in files))).toEqual([]);
  }, 60_000);
});
