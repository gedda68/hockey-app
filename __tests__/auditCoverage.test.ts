/**
 * Audit coverage: every API route that changes data must leave a trace.
 * A route file with POST / PUT / PATCH / DELETE must either wrap its handlers in auditedRoute(), write its
 * own audit entry, archive deletions, or be listed below with the reason it is exempt.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "app", "api");
// logAuthEvent / performAccountAction / ensureOrgAdmins write to the auth_events log (who did what to which login).
const TRACED = /auditedRoute|logPlatformAudit|logMemberChange|logAudit|archiveDelete|restoreDeleted|logAuthEvent|performAccountAction|ensureOrgAdmins/;
const MUTATES = /^export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\b|^export\s+const\s+(POST|PUT|PATCH|DELETE)\b/m;

const EXEMPT: Record<string, string> = {
  "auth": "sign-in, sign-out and password flows (login attempts are rate-limited and logged separately)",
  "public": "anonymous submissions and counters; nothing is changed on behalf of a signed-in person",
  "league": "fantasy league fan accounts and picks: a separate public sign-in, rate-limited, one person's own records",
  "webhooks": "payment provider callbacks, idempotent and logged by event id",
  "cron": "scheduled jobs, logged in their own run records",
  "test-level": "dev-only",
  "umpire/respond": "token response, recorded on the assignment itself with a timestamp",
  "registration": "public registration form steps",
  "clubs/[clubId]/registration-fees": "public fee quote; reads only, nothing is changed",
  "clubs/[clubId]/registration-photo": "public sign-up photo; the new member record that uses it is audited",
  "upload": "file upload; the owning record's change is what gets audited",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (e === "route.ts") out.push(p);
  }
  return out;
}
const rel = (p: string) => p.slice(ROOT.length + 1).replace(/\\/g, "/");
const exempt = (r: string) => Object.keys(EXEMPT).some((k) => r === `${k}/route.ts` || r.startsWith(`${k}/`));

describe("audit coverage", () => {
  const files = walk(ROOT).map((f) => ({ f, r: rel(f) }));
  it("finds the routes", () => expect(files.length).toBeGreaterThan(100));
  it("every mutating route is traced or explicitly exempt", () => {
    const untraced = files
      .filter(({ f, r }) => !exempt(r) && MUTATES.test(readFileSync(f, "utf8")) && !TRACED.test(readFileSync(f, "utf8")))
      .map((x) => x.r);
    expect(untraced, "Wrap these handlers with auditedRoute() or write an audit entry").toEqual([]);
  });
  it("no exemption is stale", () => {
    const stale = Object.keys(EXEMPT).filter((k) => !files.some(({ r }) => r === `${k}/route.ts` || r.startsWith(`${k}/`)));
    expect(stale).toEqual([]);
  });
});
