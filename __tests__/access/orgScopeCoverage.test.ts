/**
 * Tenant-scope coverage: an API that lets a club-level or association-level role write must also check WHICH
 * club or association the record belongs to; otherwise club A's admin could change club B's data by id.
 * A route that lets club-tier roles in (requireRole with a club role or MEDIA_CONTENT_ADMIN_ROLES, or the
 * matrix areaGuard) must use one of the scope markers below, or be listed with the reason it is exempt.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(process.cwd(), "app", "api");
const MUTATES = /^export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\b|^export\s+const\s+(POST|PUT|PATCH|DELETE)\b/m;
const LETS_CLUB_ROLES_IN = /MEDIA_CONTENT_ADMIN_ROLES|requireRole\([^)]*["'](club-admin|club-committee|registrar|coach|manager|team-selector)["']|areaGuard\(/;
const SCOPE_MARKERS = /guardEvent|sessionCoversOrg|financeScope|requireResourceAccess|userCanAccess(Club|Association)Resource|userCanMutateNewsItem|adminHomeGallerySegment|assertScopeMatch|assertPaymentMutationAccess|buildPaymentScopeFilter|rosterScopeGuard|scopeGuard\(|memberRecordGuard|guardClubRoute|clubIdsInScope|canManageTeam|requireRepTournamentResourceAccess|loadManageable|loadManaged|allowedMemberIds|session\.associationId|session\.clubId|user\.clubId|panelSeat|treasurerContext|awardsClub|recordsContext|adminGuard|reviewerGuard|verifierGuard|resolveOwner|ownersFor|actorFor|authorizeClubSite|coordinatedClub|mayRequest|canManage\(|canManageHolding|canDisclose|canWriteTo|canRunSurveyAt|canViewReports|guardHandler|ownerScope|resolveClubScope|clubListScope|memberRouteScope/;

const EXEMPT: Record<string, string> = {
  "admin/upload/document": "stores a file; the record that links to it is what carries the organisation",
  "admin/divisions": "competition division lists are one set for the whole platform and only association-level roles hold competitions.manage",
  "admin/players/check-duplicate": "read-only duplicate lookup despite using POST; writes nothing",
  "admin/ballots/[ballotId]/close": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/ballots/[ballotId]/vote": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/bulk-import/[entity]": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/meetings/[id]/nominations": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/meetings/[id]/results/complete": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/meetings/[id]/results": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/meetings/[id]": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/meetings": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/nominations/periods": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/nominations/submit": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/rosters/bulk": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/rosters": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/selection-panels/[windowId]/settings": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/stats": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/training/outbox": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "admin/vacancies": "KNOWN GAP: matrix area guard only; per-organisation check still to add (tracked)",
  "rosters": "writes need an association-level administrator; rosters are not club data",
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
const exempt = (r: string) => Object.keys(EXEMPT).some((k) => r === `${k}/route.ts`);

describe("tenant scope coverage", () => {
  const files = walk(ROOT).map((f) => ({ f, r: rel(f), s: readFileSync(f, "utf8") }));
  it("every route that lets club-tier roles write checks which organisation the record belongs to", () => {
    const open = files.filter(({ r, s }) => !exempt(r) && MUTATES.test(s) && LETS_CLUB_ROLES_IN.test(s) && !SCOPE_MARKERS.test(s)).map((x) => x.r);
    expect(open, "Add an organisation check (sessionCoversOrg / requireResourceAccess / guardEvent …) or list the route with a reason").toEqual([]);
  });
  it("no exemption is stale", () => {
    expect(Object.keys(EXEMPT).filter((k) => !files.some(({ r }) => r === `${k}/route.ts`))).toEqual([]);
  });
});
