# Architecture and data model

Version 1.0, December 2026. Applies to the `main` branch. For the endpoint-by-endpoint view see [the API reference](../api/README.md).

## 1. What the system is

A multi-tenant platform for running hockey: associations (which can have child associations), the clubs under them, teams and squads, competitions and tournaments, representative selection, officials, finance, and the public websites for all of those. One deployment serves every association, and each sees only its own data.

| Layer | Technology |
|---|---|
| Web app | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Database | MongoDB (native driver, no ORM) |
| Hosting | Vercel (serverless functions, edge `proxy.ts`, cron jobs) |
| Email, SMS, chat apps, push | Resend, Twilio, WhatsApp Business, Web Push (VAPID) |
| Payments | Stripe and PayPal, behind one gateway layer with a "pretend card" mode |
| File storage | Vercel Blob |
| Tests | Vitest (unit and route tests), Playwright (end-to-end smoke) |

## 2. How a request flows

1. **Edge (`proxy.ts`).** Runs before every page request. It resolves the tenant from the host name (see section 3), verifies the signed session cookie, and checks the URL prefix against the person's roles (`lib/auth/adminRouteAccess.ts`). Not signed in means a redirect to login for pages, and a JSON 401 or 403 for `/api/*`.
2. **Page or route.** Public pages live in `app/(website)`, the signed-in admin and member screens in `app/(admin)/admin`, and the API in `app/api`.
3. **API guards (authoritative).** Each API route repeats the checks itself, because the edge is only a convenience:
   - *Permission:* `requirePermission` or `requireAnyPermission` (`lib/auth/middleware.ts`), from the role definitions in `lib/types/roles.ts`.
   - *Area:* `areaGuard("members", "PUT")` checks the association's access matrix, a per-role read or write level for each area of work (`lib/access/enforce.ts`).
   - *Scope:* `requireResourceAccess` and similar checks confirm that the club, association, team or member in the URL is inside what the caller may reach.
4. **Audit.** Writes go through `auditedRoute`, which records who did what, to which organisation, in `platform_audit_log`.
5. **Notifications.** Things that need telling to people go through the notification engine (section 6).

Three automated tests keep this honest: every write route must have an `areaGuard` (or a listed exception), every mutating route must be audited, and every route that uses `areaGuard` must also carry a scope check.

## 3. Tenants and domains

Each association and club has a portal slug, so `bha.example.org` shows the Brisbane association's site and `chc.example.org` a club's. `lib/tenant/portalHost.ts` maps the host (or `?portal=` in development, or `bha.localhost:3001` locally) to the organisation record. The slug gives the public pages their colours, logo, menus and content. Public club pages look the same whether or not the visitor is signed in. Every list in the admin screens is filtered to what the signed-in person's organisations own.

## 4. The organisation tree

```mermaid
flowchart TB
  A1["Association (state)"] --> A2["Association (region)"]
  A2 --> C["Club"]
  A1 --> C2["Club"]
  C --> T["Team / squad"]
  A2 --> SC["Season competition"]
  SC --> F["Fixtures"]
  A1 --> RT["Rep tournaments"]
  RT --> RF["Rep fixtures"]
  C --> M["Members (people)"]
  M --> R["Roles held, by organisation"]
```

- An association has at most one parent. A club belongs to one association.
- A person (`members`) can belong to several clubs and hold several roles, each tied to an organisation. Their **active context** (a club, an association, or personal) decides which role applies.
- Children are linked to guardians. Guardians act for them where the rules allow, and the child's own details are never shown publicly.

## 5. Roles and access

Three independent things decide what someone can do. All three must allow it.

| Layer | Question | Where |
|---|---|---|
| Role permission | Does their role include this kind of action at all? | `lib/types/roles.ts` |
| Access matrix | Has this organisation allowed their role to read, edit or administer this area? | `lib/access/matrix.ts`, `matrixData.ts` |
| Scope | Is the thing they are touching inside their organisations? | `lib/access/orgScope.ts`, `memberScope.ts` |

Roles run from `super-admin` (platform) through association roles (admin, committee, registrar, competition, selector, coach), club roles (admin, committee, coach, manager, registrar, umpire, technical official), to volunteer, media, player, member, parent and public. Matrix codes per area are none, view public, own records, read, edit, admin. A role marked "Blue Card" only becomes active while the holder has a valid check. Nobody gets a role silently: roles are created when the person accepts an appointment.

## 6. Notifications

`lib/notifications/engine.ts` works out what a member should be told when they open the app (and from a daily cron), and stores each item once in `member_notifications` (the in-app inbox, de-duplicated by a key). Extra channels (email, SMS, WhatsApp, push) are sent for the items a person has switched on in their preferences. Every send is logged in `notification_deliveries`. In the training environment nothing is sent; messages are kept in `training_outbox`.

Announcements written by administrators ride the same engine, so they reach people in the inbox and on their chosen channels. They can be limited to teams or an age group.

## 7. Scoring, results and statistics

- Fixtures live in `league_fixtures` (association competitions) and `rep_tournament_fixtures` (representative tournaments). A result can be entered by hand, by a live scorer, or by an ingest feed.
- Live scoring records match events (goals, cards, shootout shots, bonus-goal attempts) on the fixture. The score is calculated from the events. Players who played, and goalkeepers, come from the match line-up.
- Results move through draft, submitted and approved. Disputes are recorded in `result_disputes`.
- Player statistics come from approved games and are built from the events. Shootout and bonus goals count in the team score but not in a player's goal tally. Rep games count in a player's history alongside club games.

## 8. Data model

All data is in one MongoDB database (`DB_NAME`; the training copy has its own). Collections are grouped below. The field-level reference for the core five collections is [db-schema.md](../db-schema.md); the schemas for the newer ones are in `lib/db/schemas/*.ts` (zod).

| Area | Collections |
|---|---|
| Organisations | `associations`, `clubs`, `config`, `config_relationships`, `club_roles`, `club_site_pages`, `association_notices`, `club_notices` |
| People | `members`, `users`, `families`, `guardian_consents`, `member_credentials`, `credential_evidence`, `member_suspensions`, `member_injuries`, `member_playing_history`, `member_change_logs`, `members_merged_backup` |
| Roles and appointments | `member_roles`, `role_appointments`, `role_requests`, `role_holding_log` |
| Teams and rosters | `teams`, `rosters`, `squad_pools`, `players`, `association_player_pool` |
| Competitions | `competitions`, `season_competitions`, `divisions`, `league_fixtures`, `fixture_lineups`, `fixture_team_stats`, `result_disputes`, `competition_awards`, `pitch_calendar_entries`, `association_venues` |
| Rep and selection | `rep_tournaments`, `rep_tournament_fixtures`, `team_tournament_entries`, `rep_nominations`, `nomination_windows`, `selection_panels`, `selection_scores`, `selection_events`, `selection_exemptions`, `ballots`, `ballot_votes` |
| Officials | `association_official_register`, `association_official_rules`, `technical_official_register`, `officiating_requirements`, `umpire_assignments`, `umpire_interest`, `umpire_match_payment_lines`, `match_reports`, `umpire_mentor_reports` |
| Money | `payments`, `payment_attempts`, `fee_plans`, `fee_reminders`, `member_tournament_fees`, `income_ledger`, `expense_ledger`, `association_invoices`, `payee_profiles`, `stripe_events`, `shop_*` |
| Communication | `member_notifications`, `notification_deliveries`, `announcements`, `communication_hub_settings`, `news`, `events`, `reminder_log` |
| Volunteers and meetings | `volunteer_shifts`, `volunteer_signups`, `club_volunteer_duty_leads`, `club_meetings`, `meeting_rsvps`, `rsvp_requests`, `surveys` |
| Privacy and safety | `privacy_requests`, `privacy_incidents`, `club_incidents`, `integrity_cases`, `member_audit_log`, `platform_audit_log`, `auth_events` |

### Conventions

- Every organisation-owned record carries its owner: `owningAssociationId` or `clubId` (clubs are looked up by id or slug). Queries always include it.
- Identifiers are strings generated by the app (`fixtureId`, `memberId`, `teamId`) and are what other records point to. MongoDB `_id` is never exposed.
- Dates are ISO 8601 strings in UTC. Money is whole cents. Sensitive identity numbers are stored encrypted (see the security guide).
- Most documents have `createdAt` and `updatedAt`. Records that matter legally are archived or de-identified, not hard deleted.

### Indexes

Index definitions are kept in `scripts/setup-indexes.ts` (`npm run setup:indexes`). Run it after adding a collection that is queried on a new field.

## 9. Where to find things in the code

| Looking for | Look in |
|---|---|
| Role and permission definitions | `lib/types/roles.ts` |
| Access matrix | `lib/access/` |
| Route guards | `lib/auth/middleware.ts`, `lib/access/enforce.ts` |
| Notification engine | `lib/notifications/` |
| Competition rules (shootouts, bonus goals, ladders) | `lib/competitions/` |
| Rep tournaments and selection | `lib/rep/`, `lib/tournaments/`, `lib/nominations/` |
| Officials | `lib/officiating/` |
| Privacy and retention | `lib/privacy/`, `lib/security/` |
| Tenant resolution | `lib/tenant/`, `proxy.ts` |
| Database schemas (zod) | `lib/db/schemas/` |

## 10. Known limits

- Rate limiting is in memory per server instance. Move to a shared store (Upstash Redis is described in `lib/rateLimit.ts`) if the app runs on many instances.
- Several club reports (data health, compliance) load up to 5,000 member records per club into memory; a club larger than that needs those checks moved into database queries.
- Emails and SMS are sent inline from request handlers or crons; there is no separate queue, so a provider outage delays the request that triggered it.
