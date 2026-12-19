/**
 * Route guard inventory (C7).
 *
 * Every API route file must either call an access guard / session check somewhere in it, or be listed
 * below as public by design with the reason. A new route with neither fails this test, so "forgot the
 * guard" cannot ship silently. The edge proxy only checks that someone is signed in for /api/admin, and
 * treats several prefixes (/api/clubs, /api/rosters, /api/nominations, ...) as fully public, so the
 * handler is the real gate.
 *
 * This is a file-level net: it proves a guard exists in the file, not that every handler in it uses one.
 * Per-handler review of routes under public prefixes is recorded in the audit doc.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const GUARD =
  /requirePermission|requireAnyPermission|requireResourceAccess|requireAuth|requireRole|getSession\(|areaGuard|scopeGuard|assertScopeMatch|guardClubRoute|treasurerContext|recordsContext|CRON_SECRET|cookies\(|constructWebhookEvent|constructEvent|\bguard[A-Z]\w*\(|\brequire[A-Z]\w*\(|Context\(|Access\(|authorize|canManage|canRun|loadManage|\bwho\(|\bload\(/;

const PUBLIC_BY_DESIGN: Record<string, string> = {
  // Public site content: read-only, no personal data
  "config/global": "site-wide public settings",
  "league/signup": "fantasy league: public sign-up for a fan account (rate-limited, same reply whether or not the email exists)",
  "league/verify": "fantasy league: confirms an emailed one-time link",
  "league/resend": "fantasy league: new confirmation link; same reply whether or not an account exists",
  "league/login": "fantasy league: fan sign-in (rate-limited, locks after repeated failures)",
  "league/logout": "fantasy league: clears the fan cookie",
  "league/leagues": "fantasy league: the open leagues; public list, plus which the signed-in fan has joined",
  "league/leagues/[leagueId]": "fantasy league: a league's games; public, with the signed-in fan's own tips when there is one",
  "league/leagues/[leagueId]/join": "fantasy league: join or leave; checks the fan session in the handler",
  "league/leagues/[leagueId]/tips": "fantasy league: save the fan's own tips; checks the fan session in the handler",
  "league/leagues/[leagueId]/board": "fantasy league: nicknames and points only; a private group's board checks membership in the handler",
  "league/leagues/[leagueId]/groups": "fantasy league: the fan's own private groups; checks the fan session in the handler",
  "league/groups/join": "fantasy league: join a private group by invite code; fan session and rate limit in the handler",
  "league/groups/[groupId]": "fantasy league: leave a private group; checks the fan session in the handler",
  "league/leagues/[leagueId]/report": "fantasy league: a fan reports a nickname; fan session and rate limit in the handler, same reply whether or not the nickname exists",
  "league/leagues/[leagueId]/squad": "fantasy league: public pool of opted-in adult players (GET); fan session and rate limit in the handler (PUT)",
  "league/leagues/[leagueId]/squad-board": "fantasy league: nicknames and points only",
  "league/me": "fantasy league: the signed-in fan's own nickname, or delete their own account; checked with the fan session in the handler",
  "public/health": "uptime check: only says whether the database answers; no data, no secrets",
  "public/tenant": "portal branding lookup",
  "public/resolve-portal-host": "portal host to slug lookup",
  "public/ladder": "published ladder with club logos for the portal frame",
  "public/division-matches": "published fixtures",
  "files/[...path]": "private files: signed-in people, or a photo whose member consented to show it publicly; checked in the handler",
  "public/match-centre/[fixtureId]": "published match page data",
  "member/chat/count": "signed-in member's own chats; membership checked in the handler",
  "member/chat/groups": "signed-in member's own chats; membership checked in the handler",
  "member/chat/groups/[groupId]": "signed-in member's own chats; membership checked in the handler",
  "member/chat/groups/[groupId]/messages": "signed-in member's own chats; membership checked in the handler",
  "member/chat/groups/[groupId]/messages/[messageId]": "signed-in member's own chats; membership checked in the handler",
  "member/chat/contacts": "signed-in member's own chats; membership and administrator rights checked in the handler",
  "member/chat/groups/[groupId]/members": "signed-in member's own chats; membership and administrator rights checked in the handler",
  "member/chat/groups/[groupId]/members/[memberId]": "signed-in member's own chats; membership and administrator rights checked in the handler",
  "member/chat/groups/[groupId]/attachments": "signed-in member's own chat pictures; membership checked in the handler",
  "member/chat/groups/[groupId]/attachments/[attachmentId]": "signed-in member's own chat pictures; membership checked in the handler",
  "member/chat/reports": "signed-in reviewer; chat or club scope checked in the handler",
  "member/chat/reports/[reportId]": "signed-in reviewer; chat or club scope checked in the handler",
  "public/live/[fixtureId]": "published live match feed (same data as the match page)",
  "public/leagues": "published leagues",
  "public/clubs": "public club directory",
  "public/associations/[associationId]": "public association page",
  "public/associations/[associationId]/pitch-week-calendar": "published pitch calendar",
  "public/awards": "published awards",
  "public/person/[memberId]": "name, teams and published results only, and only for people already findable on that club or association site",
  "public/figures": "season totals the organisation chose to publish; counts only, small numbers held back",
  "public/report-share/[token]": "one saved report by its private link; the token is random, only its hash is stored, and the link expires and can be switched off",
  "public/school-suggestions": "school name autocomplete",
  "public/club-team-rosters": "coaching staff only; contacts respect showEmail/showPhone consent",
  "nominations/windows": "open nomination windows listing",
  "rep-tournament-fixtures": "published tournament fixtures",
  "fixtures": "published fixtures",
  "search": "public site search (names only)",
  "competitions/player-career": "published player career stats",
  "competitions/player-stats": "published player stats",
  "tournaments": "published tournaments",
  "clubs/[clubId]": "public club profile",
  "events": "published events",
  "standings": "published ladders",
  "news": "published news",
  "calendar/league": "published league calendar feed",
  // Public submissions and link/token based endpoints
  "registration/eligibility": "public registration form step (no stored data returned)",
  "registration/generate-summary": "public registration form step (computes from the submission)",
  "registration/calculate-fees": "public registration form step (fee calculation)",
  "registration/submit": "public registration submission",
  "clubs/[clubId]/register": "public club registration submission",
  "clubs/[clubId]/invites/[token]": "invite link, token is the credential",
  "clubs/[clubId]/registration-options": "public: what a new member can join as, and the fees",
  "clubs/[clubId]/registration-lists": "public: the club drop-down options for member forms",
  "clubs/[clubId]/registration-fees": "public: the fees from the fee schedule for what a new member will do",
  "clubs/[clubId]/registration-photo": "public: a new member photo during sign-up, images only, size limited",
  "public/rsvp/[token]": "RSVP link, token is the credential",
  "public/surveys/[token]": "survey link, token is the credential",
  "payments/paypal/return": "PayPal sends the payer back here; the attempt id is looked up and PayPal itself confirms the money",
  "public/shop-orders/[orderId]": "order pay link, the token in the email is the credential",
  "public/shop-orders/[orderId]/pay": "order pay link, the token in the email is the credential",
  "public/tickets/[code]": "ticket page data, the unguessable code is the credential",
  "public/tickets/[code]/qr": "ticket QR code, the unguessable code is the credential",
  "public/tickets/[code]/wallet/[kind]": "wallet pass for a ticket, the unguessable code is the credential",
  "public/shop-images/[imageId]": "published product photos",
  "public/shop/[scopeType]/[scopeId]/quote": "postage estimate for items on sale; rate-limited, no personal data",
  "public/shop/[scopeType]/[scopeId]": "published shop products and prices, no personal data",
  "public/shop/[scopeType]/[scopeId]/orders": "anyone may order; rate-limited, validated and priced on the server, members pay through their own fees",
  "public/calendar/[token]": "calendar feed, token is the credential",
  "public/match-centre/[fixtureId]/ics": "one published match as a calendar entry, same visibility as the match page",
  "umpire/respond": "emailed response link, token is the credential",
  "public/clubs/[clubId]/volunteer-duty-interest": "public volunteer interest form",
  "public/clubs/[clubId]/live": "a club's games in progress: public scores, no personal data",
  "public/partner-strip-click": "anonymous click counter",
  "public/site-event": "anonymous daily counter for page views, outbound link clicks and player profile views",
  "public/partner-strip-impression": "anonymous impression counter",
  "public/problem-report": "anyone can report a problem; rate limited, records only a page path, notifies the club or association admins",
  "public/web-vitals": "visitors' browsers post page timings; stored as daily histogram counts per page, no identity, rate limited",
  "public/csp-report": "browsers post policy violation reports here; logs one line, stores nothing",
  // Authentication itself
  "auth/login": "sign-in",
  "auth/two-step": "second step of sign-in; needs the signed challenge from the password step",
  "auth/logout": "sign-out",
  "auth/idle-settings": "the idle time-out in minutes; the page needs it before it knows who is signed in, no personal data",
  "auth/consume-session": "one-time session handoff",
  "auth/forgot-password": "password reset request",
  "auth/forgot-username": "username reminder by email; same reply whether or not the address has a login",
  "auth/reset-password": "password reset with emailed token",
  "auth/sso/callback": "SSO callback",
  // Development only (404s in production)
  "test-level": "dev-only helper, blocked when NODE_ENV is production",
};

function routes(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) routes(p, out);
    else if (e === "route.ts") out.push(p);
  }
  return out;
}

const root = join(process.cwd(), "app", "api");
const rel = (p: string) => p.slice(root.length + 1).replace(/[\\/]route\.ts$/, "").replace(/\\/g, "/");

describe("API route guards", () => {
  const files = routes(root);

  it("every route has a guard or is listed as public by design", () => {
    const missing = files
      .filter((f) => !GUARD.test(readFileSync(f, "utf8")) && !(rel(f) in PUBLIC_BY_DESIGN))
      .map(rel);
    expect(missing, "Add a guard to these routes, or list them in PUBLIC_BY_DESIGN with a reason").toEqual([]);
  });

  it("the public list has no stale entries", () => {
    const known = new Set(files.map(rel));
    const stale = Object.keys(PUBLIC_BY_DESIGN).filter((k) => !known.has(k));
    expect(stale, "These routes no longer exist: remove them from PUBLIC_BY_DESIGN").toEqual([]);
  });
});
