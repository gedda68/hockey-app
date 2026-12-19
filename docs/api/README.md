# API reference

The app exposes 612 route files under `/api`. This reference is generated from them by `npm run docs:api`, and a test fails if it is out of date, so it always matches the code. The same information as an OpenAPI 3 file is in [openapi.json](openapi.json).

## How the API works

- **Sign-in.** Browsers sign in through the app and carry a session cookie. There are no API keys for people. Scheduled jobs under `/api/cron/*` use the `CRON_SECRET` (as a `Bearer` token or `?secret=`). Ingest endpoints such as match feeds use their own token (see the operations guide).
- **Access has up to four layers, and the endpoint pages list the ones that apply.** (1) A **permission** such as `club.view`, from the person's role. (2) An **area** of the access matrix such as `members PUT`: a read or write level an association grants per role. (3) A **scope** check: the club, association or team in the URL must be inside what the person is allowed to reach, so an association only ever sees its own data. (4) Child safety rules that apply everywhere: children's details are never returned to the public, and public search returns public records only.
- **Errors.** JSON `{ "error": "message" }` with a status: 400 for a bad request (some add `details`), 401 not signed in, 403 not allowed, 404 not found, 409 conflict, 503 not configured.
- **Audit.** Writes marked "Audit log: Yes" are recorded in `platform_audit_log` with who, what, and the organisation. A test fails if a new write route is neither audited nor on the exceptions list.
- **Dates and money.** Dates are ISO 8601 strings (UTC). Money is whole cents. Local times shown to people use the association's time zone.
- **Own checks.** Routes marked "Shared secret or signed request" (webhooks, match-feed ingest) verify the caller themselves instead of using a session.
- **Public data.** Routes marked "Public (no sign-in)" only return what is public by design (published fixtures, ladders, news, public player pages).

## Contents

| Group | Endpoints |
|---|---|
| [account](account.md) | 1 |
| [admin / accounts](admin-accounts.md) | 9 |
| [admin / analytics](admin-analytics.md) | 1 |
| [admin / announcements](admin-announcements.md) | 5 |
| [admin / association / registrations](admin-association-registrations.md) | 2 |
| [admin / associations](admin-associations.md) | 61 |
| [admin / audit](admin-audit.md) | 1 |
| [admin / award / programs](admin-award-programs.md) | 2 |
| [admin / award / settings](admin-award-settings.md) | 1 |
| [admin / ballots](admin-ballots.md) | 5 |
| [admin / bulk / import](admin-bulk-import.md) | 1 |
| [admin / club / fixtures](admin-club-fixtures.md) | 1 |
| [admin / club / health](admin-club-health.md) | 1 |
| [admin / club / membership / types](admin-club-membership-types.md) | 1 |
| [admin / club / registrations](admin-club-registrations.md) | 1 |
| [admin / club / roles](admin-club-roles.md) | 1 |
| [admin / club / site](admin-club-site.md) | 4 |
| [admin / clubs](admin-clubs.md) | 19 |
| [admin / coach / analytics](admin-coach-analytics.md) | 1 |
| [admin / committee / report](admin-committee-report.md) | 1 |
| [admin / competition / votes](admin-competition-votes.md) | 1 |
| [admin / competitions](admin-competitions.md) | 1 |
| [admin / config](admin-config.md) | 7 |
| [admin / credential / ladders](admin-credential-ladders.md) | 1 |
| [admin / credentials](admin-credentials.md) | 5 |
| [admin / deleted / records](admin-deleted-records.md) | 2 |
| [admin / deliveries](admin-deliveries.md) | 2 |
| [admin / diagnostics](admin-diagnostics.md) | 1 |
| [admin / disciplinary](admin-disciplinary.md) | 3 |
| [admin / divisions](admin-divisions.md) | 1 |
| [admin / events](admin-events.md) | 2 |
| [admin / exemptions](admin-exemptions.md) | 3 |
| [admin / export / log](admin-export-log.md) | 1 |
| [admin / family / discounts](admin-family-discounts.md) | 1 |
| [admin / fee / plans](admin-fee-plans.md) | 1 |
| [admin / fee / settings](admin-fee-settings.md) | 1 |
| [admin / fees](admin-fees.md) | 1 |
| [admin / fees / summary](admin-fees-summary.md) | 1 |
| [admin / finance](admin-finance.md) | 10 |
| [admin / financials](admin-financials.md) | 1 |
| [admin / global / config](admin-global-config.md) | 1 |
| [admin / home / gallery](admin-home-gallery.md) | 2 |
| [admin / insights](admin-insights.md) | 10 |
| [admin / integrity / cases](admin-integrity-cases.md) | 2 |
| [admin / lookups](admin-lookups.md) | 5 |
| [admin / match / votes](admin-match-votes.md) | 1 |
| [admin / meetings](admin-meetings.md) | 7 |
| [admin / member / protection](admin-member-protection.md) | 1 |
| [admin / members](admin-members.md) | 8 |
| [admin / message / templates](admin-message-templates.md) | 1 |
| [admin / metadata](admin-metadata.md) | 1 |
| [admin / migrate](admin-migrate.md) | 1 |
| [admin / news](admin-news.md) | 2 |
| [admin / nomination / windows](admin-nomination-windows.md) | 2 |
| [admin / nominations](admin-nominations.md) | 8 |
| [admin / officiating / requirements](admin-officiating-requirements.md) | 1 |
| [admin / onboarding](admin-onboarding.md) | 1 |
| [admin / page / speed](admin-page-speed.md) | 1 |
| [admin / people](admin-people.md) | 1 |
| [admin / player / pool](admin-player-pool.md) | 2 |
| [admin / players](admin-players.md) | 8 |
| [admin / position / terms](admin-position-terms.md) | 1 |
| [admin / privacy / incidents](admin-privacy-incidents.md) | 2 |
| [admin / privacy / requests](admin-privacy-requests.md) | 3 |
| [admin / privacy / retention](admin-privacy-retention.md) | 1 |
| [admin / private / health / providers](admin-private-health-providers.md) | 1 |
| [admin / problem / reports](admin-problem-reports.md) | 1 |
| [admin / registrations](admin-registrations.md) | 1 |
| [admin / relationship / types](admin-relationship-types.md) | 1 |
| [admin / rep / fees](admin-rep-fees.md) | 1 |
| [admin / result / disputes](admin-result-disputes.md) | 2 |
| [admin / retention](admin-retention.md) | 1 |
| [admin / role / holders](admin-role-holders.md) | 1 |
| [admin / role / requests](admin-role-requests.md) | 2 |
| [admin / roles](admin-roles.md) | 3 |
| [admin / rosters](admin-rosters.md) | 3 |
| [admin / rsvp](admin-rsvp.md) | 3 |
| [admin / scorer](admin-scorer.md) | 1 |
| [admin / season / competitions](admin-season-competitions.md) | 28 |
| [admin / season / locks](admin-season-locks.md) | 1 |
| [admin / selection / appeals](admin-selection-appeals.md) | 2 |
| [admin / selection / events](admin-selection-events.md) | 2 |
| [admin / selection / feedback](admin-selection-feedback.md) | 1 |
| [admin / selection / panels](admin-selection-panels.md) | 4 |
| [admin / shop](admin-shop.md) | 5 |
| [admin / social](admin-social.md) | 5 |
| [admin / sponsor / bookings](admin-sponsor-bookings.md) | 1 |
| [admin / sponsor / report](admin-sponsor-report.md) | 1 |
| [admin / sponsors](admin-sponsors.md) | 1 |
| [admin / squad / pools](admin-squad-pools.md) | 2 |
| [admin / stats](admin-stats.md) | 1 |
| [admin / surveys](admin-surveys.md) | 7 |
| [admin / suspensions](admin-suspensions.md) | 2 |
| [admin / system / health](admin-system-health.md) | 1 |
| [admin / team / entries](admin-team-entries.md) | 1 |
| [admin / team / tournaments](admin-team-tournaments.md) | 4 |
| [admin / teams](admin-teams.md) | 11 |
| [admin / tournaments](admin-tournaments.md) | 15 |
| [admin / training](admin-training.md) | 1 |
| [admin / transfers](admin-transfers.md) | 2 |
| [admin / umpire / payments](admin-umpire-payments.md) | 3 |
| [admin / umpires](admin-umpires.md) | 2 |
| [admin / upload](admin-upload.md) | 2 |
| [admin / users](admin-users.md) | 3 |
| [admin / vacancies](admin-vacancies.md) | 1 |
| [admin / volunteer / shifts](admin-volunteer-shifts.md) | 5 |
| [auth](auth.md) | 16 |
| [calendar](calendar.md) | 1 |
| [checkout](checkout.md) | 1 |
| [clubs](clubs.md) | 19 |
| [competitions](competitions.md) | 2 |
| [config](config.md) | 1 |
| [cron](cron.md) | 17 |
| [events](events.md) | 2 |
| [export](export.md) | 2 |
| [files](files.md) | 1 |
| [fixtures](fixtures.md) | 1 |
| [ingest](ingest.md) | 1 |
| [league](league.md) | 14 |
| [member](member.md) | 89 |
| [news](news.md) | 1 |
| [nominations](nominations.md) | 2 |
| [payments](payments.md) | 4 |
| [players](players.md) | 2 |
| [public](public.md) | 40 |
| [records](records.md) | 6 |
| [registration](registration.md) | 5 |
| [rep / tournament / fixtures](rep-tournament-fixtures.md) | 1 |
| [role / requests](role-requests.md) | 2 |
| [rosters](rosters.md) | 1 |
| [search](search.md) | 1 |
| [standings](standings.md) | 1 |
| [test / level](test-level.md) | 1 |
| [tournaments](tournaments.md) | 1 |
| [umpire](umpire.md) | 1 |
| [upload](upload.md) | 1 |
| [uploadthing](uploadthing.md) | 1 |
| [webhooks](webhooks.md) | 1 |
