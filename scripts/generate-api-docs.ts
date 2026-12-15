// Builds docs/api from the route files. Run: npm run docs:api   (npm run docs:api -- --check only verifies)
import fs from "node:fs";
import path from "node:path";
import { buildGroups, parseRoute, renderGroup, renderIndex, renderOpenApi, type Endpoint } from "../lib/docs/apiReference";

export function collectRoutes(root = process.cwd()): Endpoint[] {
  const base = path.join(root, "app", "api");
  const out: Endpoint[] = [];
  const walk = (dir: string) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (ent.name === "route.ts") out.push(parseRoute(fs.readFileSync(p, "utf8"), path.relative(root, p).replace(/\\/g, "/")));
    }
  };
  walk(base);
  return out;
}

export function buildFiles(root = process.cwd()): Record<string, string> {
  const endpoints = collectRoutes(root);
  const groups = buildGroups(endpoints);
  const files: Record<string, string> = { "README.md": renderIndex(groups), "openapi.json": JSON.stringify(renderOpenApi(endpoints), null, 2) + "\n" };
  for (const g of groups) files[`${g.id}.md`] = renderGroup(g) + "\n";
  return files;
}

if (process.argv[1] && /generate-api-docs/.test(process.argv[1])) {
  const dir = path.join(process.cwd(), "docs", "api");
  const files = buildFiles();
  if (process.argv.includes("--check")) {
    const stale = Object.entries(files).filter(([n, c]) => !fs.existsSync(path.join(dir, n)) || fs.readFileSync(path.join(dir, n), "utf8") !== c).map(([n]) => n);
    if (stale.length) { console.error(`API docs are out of date (${stale.length} files). Run: npm run docs:api`); process.exit(1); }
    console.log("API docs are up to date.");
  } else {
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (!(f in files)) fs.rmSync(path.join(dir, f));
    for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(dir, n), c);
    console.log(`Wrote ${Object.keys(files).length} files to docs/api`);
  }
}
