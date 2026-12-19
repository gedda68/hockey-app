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
const OUT_OF_SCOPE = ["auth", "public", "webhooks", "cron", "test-level", "registration", "upload", "uploadthing", "member", "checkout", "payments", "nominations", "events", "search", "export", "config", "calendar", "fixtures", "standings", "news", "role-requests", "league"];
// Write handlers that are not organisation data, each with why the matrix does not apply. Matched by route prefix.
// A change to this list should be reviewed: an entry here means a role set to "view" is not stopped by the matrix.
export const EXEMPT: Record<string, string> = {
  "account/two-step": "a person managing their own sign-in",
  "admin/accounts": "account hierarchy rules (requireAccountAdmin) decide who may act on whom",
  "admin/config": "platform configuration: needs system.settings, held only by a super administrator",
  "admin/global-config": "platform configuration: system.settings (super administrator only)",
  "admin/club-membership-types": "platform lists: system.settings (super administrator only)",
  "admin/private-health-providers": "platform lists: system.settings (super administrator only)",
  "admin/relationship-types": "platform lists: system.settings (super administrator only)",
  "admin/deleted-records": "restoring deleted records: system.manage (super administrator only)",
  "admin/users": "user accounts: system.users (super administrator only)",
  "admin/result-disputes": "club officials raise and association competition officials decide: lib/disputes/rules.ts checks role, club and association on every call",
  "admin/upload": "file upload: each target is permission-checked inside the handler",
  "clubs/[clubId]/register": "public registration: the invite token is the authority",
  "clubs/[clubId]/registration-fees": "public fee quote for an open registration",
  "clubs/[clubId]/registration-photo": "public registration photo, rate-limited and type-checked",
  "ingest": "outside services: possession of the ingest token is the authority, and they only propose events for a person to confirm",
  "umpire/respond": "emailed link: possession of the token is the authority",
};
const exempt = (route: string) => Object.keys(EXEMPT).some((p) => route === p || route.startsWith(p + "/"));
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
    if (exempt(r.replace(/\/route\.ts$/, ""))) continue;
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
