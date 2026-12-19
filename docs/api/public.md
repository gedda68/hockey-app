# API: public

40 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/public/associations/{associationId}

> GET /api/public/associations/[associationId]
> Epic I — minimal public association profile for hub pages (no auth secrets).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `associationId` |
| Source | `app/api/public/associations/[associationId]/route.ts` |

## `GET` /api/public/associations/{associationId}/pitch-week-calendar

> GET /api/public/associations/[associationId]/pitch-week-calendar
> Epic V3 — Week: ?weekStart=YYYY-MM-DD | Month: ?month=YYYY-MM (UTC). Optional venueId.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `associationId` |
| Query parameters | `month`, `weekStart`, `venueId` |
| Source | `app/api/public/associations/[associationId]/pitch-week-calendar/route.ts` |

## `GET` /api/public/awards

> GET — public competition awards for a published league or visible tournament.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `seasonCompetitionId`, `tournamentId` |
| Source | `app/api/public/awards/route.ts` |

## `GET` /api/public/calendar/{token}

> GET /api/public/calendar/<token>.ics — a member's (or child's) matches, training and duties as an iCalendar feed
> for Google, Apple or Outlook calendars to subscribe to. The long random link is the key: anyone who has it can read
> the calendar, and the person it belongs to can replace or stop it at any time.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `token` |
| Source | `app/api/public/calendar/[token]/route.ts` |

## `GET` /api/public/club-team-rosters

> GET /api/public/club-team-rosters?clubId=&season=
> Unauthenticated: coaching staff only, contacts respect showEmail/showPhone (G3).

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `clubId`, `season` |
| Source | `app/api/public/club-team-rosters/route.ts` |

## `GET` /api/public/clubs

> Public club directory — returns only safe, non-sensitive fields.
> No authentication required.
>
> Fields returned: name, slug, shortName, logoUrl, city, state, status (active only).
> Email, contacts, admin metadata, and internal IDs are never exposed here.
>
> Admin club management (all fields) → GET /api/clubs  (requires club.view permission)

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `q`, `associationId` |
| Source | `app/api/public/clubs/route.ts` |

## `GET` /api/public/clubs/{clubId}/live

> GET /api/public/clubs/[clubId]/live → the club's games in progress (public scores, no personal data).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Source | `app/api/public/clubs/[clubId]/live/route.ts` |

## `POST` /api/public/clubs/{clubId}/volunteer-duty-interest

> POST — O3 public interest form (pathways → duty roster). Not authenticated.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Body validated by | `PublicVolunteerDutyInterestSchema` |
| Audit log | No |
| Source | `app/api/public/clubs/[clubId]/volunteer-duty-interest/route.ts` |

## `GET` /api/public/competitions/fixtures-export

> GET /api/public/competitions/fixtures-export
>   ?seasonCompetitionId=… (one division)  or  ?season=2027 (every division of the year)
>   &round=next|week|all|<n>  &clubId=…  &teamId=…  &my=1  &view=results|upcoming  &status=Final|Live|Scheduled  &format=xlsx|csv
> Published matches only, in the same order and with the same filters as the Match Day page.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/public/competitions/fixtures-export/route.ts` |

## `POST` /api/public/csp-report

> POST /api/public/csp-report — where browsers send content-security-policy violation reports (the policy is report-only).
> Each report becomes one log line: which rule, and the host of what would have been blocked. Nothing is stored.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/public/csp-report/route.ts` |

## `GET` /api/public/division-matches

> GET /api/public/division-matches?seasonCompetitionId=…
> Compact list of a season competition's published matches (match centre quick links).

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `seasonCompetitionId` |
| Source | `app/api/public/division-matches/route.ts` |

## `GET` /api/public/figures

> The season totals this club or association has chosen to show publicly. Counts only; small numbers are held back.

| | |
|---|---|
| Access | Public (no sign-in) |
| Source | `app/api/public/figures/route.ts` |

## `GET` /api/public/health

> GET /api/public/health — a yes/no for uptime monitors: can the site reach its database? No details, no secrets.
>   200 { ok: true }   503 { ok: false }

| | |
|---|---|
| Access | Public (no sign-in) |
| Source | `app/api/public/health/route.ts` |

## `GET | POST` /api/public/integrity

> /api/public/integrity
>   POST  lodge a concern. Signed in: it's recorded as yours (unless you choose anonymous). Anonymous: you get a
>         reference and a private key to check progress; nothing links the report to you.
>   GET   ?ref=&key=  progress of an anonymous report (status only)

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `ref`, `key` |
| Audit log | No |
| Source | `app/api/public/integrity/route.ts` |

## `GET` /api/public/ladder

> GET /api/public/ladder?seasonCompetitionId=…  → the ladder with club logos, for the portal's Ladder card (public, read-only).

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `seasonCompetitionId` |
| Source | `app/api/public/ladder/route.ts` |

## `GET` /api/public/leagues

> GET /api/public/leagues?season=2026&owningAssociationId=
> Epic I — list published / in-progress / completed season competitions for public hubs.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `season`, `owningAssociationId` |
| Source | `app/api/public/leagues/route.ts` |

## `GET` /api/public/live/{fixtureId}

> GET /api/public/live/[fixtureId]?since=<eventId>
> The live feed for one match: score, game minute and latest events. Public, tenant-gated, short cache.
> Used by the live match page, the stream overlay and anything else that wants to follow a match.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `fixtureId` |
| Query parameters | `since` |
| Source | `app/api/public/live/[fixtureId]/route.ts` |

## `GET` /api/public/match-centre/{fixtureId}

> GET /api/public/match-centre/[fixtureId]
> Epic O1 — JSON snapshot for public match centre (tenant-gated); used for short polling.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `fixtureId` |
| Source | `app/api/public/match-centre/[fixtureId]/route.ts` |

## `GET` /api/public/match-centre/{fixtureId}/ics

> GET /api/public/match-centre/[fixtureId]/ics — one match as a calendar file (Apple, Google and Outlook import it).
> Same visibility as the public match centre: a match that isn't public isn't found here either.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `fixtureId` |
| Source | `app/api/public/match-centre/[fixtureId]/ics/route.ts` |

## `POST` /api/public/partner-strip-click

> POST — O4 privacy-safe partner strip outbound click (aggregated daily counts only).

| | |
|---|---|
| Access | Public (no sign-in) |
| Body validated by | `BodySchema` |
| Audit log | No |
| Source | `app/api/public/partner-strip-click/route.ts` |

## `POST` /api/public/partner-strip-impression

> POST — privacy-safe sponsor impression: "these sponsors were on screen" (aggregated daily counts only).

| | |
|---|---|
| Access | Public (no sign-in) |
| Body validated by | `BodySchema` |
| Audit log | No |
| Source | `app/api/public/partner-strip-impression/route.ts` |

## `GET` /api/public/person/{memberId}

> GET /api/public/person/:memberId?club=&assoc=&all=
> The public information about a person found in a search, grouped by role. Same scope rules as the search itself;
> 404 unless they are findable there (or have a published match appointment).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `memberId` |
| Source | `app/api/public/person/[memberId]/route.ts` |

## `POST` /api/public/problem-report

> POST /api/public/problem-report  { kind, message, path?, contactOk?, clubId?, associationId? }
> Anyone can report a problem; signed-in people are recorded as the reporter (contact details only if they agree).
> The report goes to the club or association it came from, and its admins are emailed. Rate limited.

| | |
|---|---|
| Access | Signed-in user |
| Audit log | No |
| Source | `app/api/public/problem-report/route.ts` |

## `GET` /api/public/report-share/{token}

> A saved report opened by its private link: view only, one report, until the link expires or is switched off.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `token` |
| Source | `app/api/public/report-share/[token]/route.ts` |

## `GET` /api/public/resolve-portal-host

> GET /api/public/resolve-portal-host
>
> Maps a public URL segment (club path id/slug or association key) to the
> portal subdomain used in {slug}.{PORTAL_ROOT_DOMAIN}. Used by middleware
> (Edge fetch) to redirect apex → tenant for club/association public pages.
>
> Query (one required):
>   clubsSegment   — first segment under /clubs/[segment]/…
>   associationKey — first segment under /associations/[key]/…

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `clubsSegment`, `associationKey` |
| Source | `app/api/public/resolve-portal-host/route.ts` |

## `GET | POST` /api/public/rsvp/{token}

> GET/POST /api/public/rsvp/<token> → the page behind the email link. The token is the person's own invitation.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `token` |
| Audit log | No |
| Source | `app/api/public/rsvp/[token]/route.ts` |

## `GET` /api/public/school-suggestions

> GET /api/public/school-suggestions?type=school|district&q=kel — names others have already entered, to keep spelling consistent.
> Only school and district names are returned; nothing about any person.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `type`, `q` |
| Source | `app/api/public/school-suggestions/route.ts` |

## `GET` /api/public/shop-images/{imageId}

> GET /api/public/shop-images/{imageId}   a product photo.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `imageId` |
| Source | `app/api/public/shop-images/[imageId]/route.ts` |

## `GET` /api/public/shop-orders/{orderId}

> GET /api/public/shop-orders/{orderId}?t=token   what to pay and the ways to pay it. The token (from the order email) is the credential.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `orderId` |
| Query parameters | `t` |
| Source | `app/api/public/shop-orders/[orderId]/route.ts` |

## `POST` /api/public/shop-orders/{orderId}/pay

> POST /api/public/shop-orders/{orderId}/pay   { t, method }   start paying an order, signed in or not.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `orderId` |
| Audit log | No |
| Source | `app/api/public/shop-orders/[orderId]/pay/route.ts` |

## `GET` /api/public/shop/{scopeType}/{scopeId}

> GET /api/public/shop/{club|association}/{id}
> What is on sale: products that are switched on and not yet closed, with sizes/tickets (and what's left) and prices.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `scopeType`, `scopeId` |
| Source | `app/api/public/shop/[scopeType]/[scopeId]/route.ts` |

## `POST` /api/public/shop/{scopeType}/{scopeId}/orders

> POST /api/public/shop/{club|association}/{id}/orders
> Body: { lines: [{ productId, variantId, qty, age? }], fulfilment: "pickup"|"ship", contact?, address?, note? }
> Anyone can order. Members who are signed in pay through their fees; everyone else pays when they collect or at the door.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | No |
| Source | `app/api/public/shop/[scopeType]/[scopeId]/orders/route.ts` |

## `POST` /api/public/shop/{scopeType}/{scopeId}/quote

> POST /api/public/shop/{club|association}/{id}/quote   { lines, address: { state, postcode } }   the postage for these items.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | No |
| Source | `app/api/public/shop/[scopeType]/[scopeId]/quote/route.ts` |

## `POST` /api/public/site-event

> POST — privacy-safe site statistics: a page view, an outbound link click or a player profile view, counted per day
> for the club or association whose site it is (worked out from the host). No visitor is identified.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/public/site-event/route.ts` |

## `GET | POST` /api/public/surveys/{token}

> GET  /api/public/surveys/{token}             the survey behind a personal email link (no sign-in needed)
> POST /api/public/surveys/{token} { answers } submit it
> The token is the person's private invitation: it only opens their own invitation, once.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `token` |
| Audit log | No |
| Source | `app/api/public/surveys/[token]/route.ts` |

## `GET` /api/public/tenant

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `portal` |
| Source | `app/api/public/tenant/route.ts` |

## `GET` /api/public/tickets/{code}

> GET /api/public/tickets/{code}   the ticket behind a QR code, and which wallets can hold it. The code is the credential.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `code` |
| Source | `app/api/public/tickets/[code]/route.ts` |

## `GET` /api/public/tickets/{code}/qr

> GET /api/public/tickets/{code}/qr[?format=png]   the ticket's QR code (SVG by default).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `code` |
| Query parameters | `format` |
| Source | `app/api/public/tickets/[code]/qr/route.ts` |

## `GET` /api/public/tickets/{code}/wallet/{kind}

> GET /api/public/tickets/{code}/wallet/{apple|google|samsung}
> apple: a .pkpass file. google and samsung: a redirect to the wallet's "add" page. 501 when that wallet isn't set up.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `code`, `kind` |
| Source | `app/api/public/tickets/[code]/wallet/[kind]/route.ts` |

## `POST` /api/public/web-vitals

> POST /api/public/web-vitals  { name: LCP|INP|CLS|FCP|TTFB, value, path }
> One timing from a visitor's browser, filed into a daily histogram per page and measure. Stores counts only:
> no visitor id, no address, no query string. Rate limited, and always answers 204.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/public/web-vitals/route.ts` |

