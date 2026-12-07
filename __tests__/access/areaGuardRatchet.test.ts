/**
 * Roles & Access Matrix coverage ratchet.
 * A route that changes data should also answer to the matrix (areaGuard / scopeGuard), so a role set to "view"
 * can't add, edit or delete. Not every route has been moved over yet; those are listed in areaGuardBaseline.json.
 * This test fails when a NEW write handler is added without a guard, and also when a listed handler has since
 * been guarded (so the list only ever shrinks). Regenerate with:  UPDATE_BASELINE=1 npx vitest run __tests__/access/areaGuardRatchet.test.ts
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "app", "api");
const BASELINE = join(process.cwd(), "__tests__", "access", "areaGuardBaseline.json");
// Not organisation data: sign-in flows, public forms, provider callbacks, jobs, a person's own records, uploads.
const OUT_OF_SCOPE = ["auth", "public", "webhooks", "cron", "test-level", "registration", "upload", "uploadthing", "member", "checkout", "payments", "nominations", "events", "search", "export", "config", "calendar", "fixtures", "standings", "news", "role-requests"];
const GUARD = /areaGuard|scopeGuard|rosterScopeGuard|memberRecordGuard/;

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (e === "route.ts") out.push(p);
  }
  return out;
}

function unguardedWrites(): string[] {
  const out: string[] = [];
  for (const f of walk(ROOT)) {
    const r = f.slice(ROOT.length + 1).replace(/\\/g, "/");
    if (OUT_OF_SCOPE.includes(r.split("/")[0])) continue;
    const parts = readFileSync(f, "utf8").split(/^(?=export\s+(?:async\s+function|const)\s+(?:POST|PUT|PATCH|DELETE)\b|async function (?:POST|PUT|PATCH|DELETE)_handler)/m);
    for (const part of parts.slice(1)) {
      const m = /^(?:export\s+(?:async\s+function|const)\s+|async function )(POST|PUT|PATCH|DELETE)/.exec(part);
      if (!m) continue;
      if (part.length < 200 && part.includes("_handler")) continue; // export const POST = wrap(POST_handler)
      if (!GUARD.test(part)) out.push(`${r.replace(/\/route\.ts$/, "")}:${m[1]}`);
    }
  }
  return [...new Set(out)].sort();
}

describe("matrix coverage ratchet", () => {
  const now = unguardedWrites();
  if (process.env.UPDATE_BASELINE) writeFileSync(BASELINE, JSON.stringify(now, null, 1) + "\n");
  const baseline: string[] = JSON.parse(readFileSync(BASELINE, "utf8"));
  it("no new write handler is missing a matrix guard", () => {
    expect(now.filter((x) => !baseline.includes(x)), "Add areaGuard(area, method) to these handlers").toEqual([]);
  });
  it("the baseline only lists handlers that still lack a guard", () => {
    expect(baseline.filter((x) => !now.includes(x)), "These are guarded now: regenerate the baseline (see the comment at the top)").toEqual([]);
  });
});
