# API: cron

17 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/cron/admin-handover-reminders

> GET /api/cron/admin-handover-reminders — reminds outgoing and incoming administrators when the hand-back checklist is overdue.
> Auth: Bearer CRON_SECRET or ?secret=. ?dryRun=true counts without sending.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun` |
| Source | `app/api/cron/admin-handover-reminders/route.ts` |

## `GET` /api/cron/admin-weekly-digest

> GET /api/cron/admin-weekly-digest
>
> Weekly admin digest: emails an association's administrators what needs their attention
> (results to approve, matches without umpires, overdue umpire reports).
> Opt-in per association: communication_hub_settings.adminDigestEnabled.
> Deduped per person per week in reminder_log { type: "admin_weekly_digest", associationId, weekKey, email }.
>
> Query: ?secret=CRON_SECRET (or Bearer) · ?dryRun=true · ?associationId=bha

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun`, `associationId` |
| Source | `app/api/cron/admin-weekly-digest/route.ts` |

## `GET` /api/cron/affiliation-reminders

> GET /api/cron/affiliation-reminders — reminds clubs about unpaid affiliation fees (30 and 7 days before the due date, and 7 days after).
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=. ?dryRun=true lists what would be sent.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun` |
| Source | `app/api/cron/affiliation-reminders/route.ts` |

## `GET` /api/cron/archive-reports

> GET /api/cron/archive-reports — saves each club's and association's reports once a month so history builds up on its own.
> Runs on days 1 to 5; organisations already saved for the month are skipped, so a long list simply carries over.
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret` |
| Source | `app/api/cron/archive-reports/route.ts` |

## `GET` /api/cron/chat-retention

> GET /api/cron/chat-retention — deletes chat messages, pictures and resolved report records past their retention period.
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret` |
| Source | `app/api/cron/chat-retention/route.ts` |

## `GET` /api/cron/entry-reminders

> GET /api/cron/entry-reminders — reminds clubs with no team entered that entries close in 7 days and 1 day.
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=. ?dryRun=true lists what would be sent.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun` |
| Source | `app/api/cron/entry-reminders/route.ts` |

## `GET` /api/cron/events-complete

> GET /api/cron/events-complete — marks scheduled events that have finished as Completed.
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret` |
| Source | `app/api/cron/events-complete/route.ts` |

## `GET` /api/cron/exemption-retention

> GET /api/cron/exemption-retention — deletes exemption evidence once its retention period has passed.
> The request record and its steps stay (they are the decision history); only the files go.
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret` |
| Source | `app/api/cron/exemption-retention/route.ts` |

## `GET` /api/cron/fine-reminders

> GET /api/cron/fine-reminders — reminds associations about fines they have not paid (14, 28 and 42 days after issue).
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=. ?dryRun=true lists what would be sent.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun` |
| Source | `app/api/cron/fine-reminders/route.ts` |

## `GET` /api/cron/membership-renewal-reminder

> GET /api/cron/membership-renewal-reminder
>
> Monthly cron job — finds members whose membership expires within 30 days
> and sends a renewal reminder email + creates a persistent in-app notification
> that surfaces as a banner on every admin portal login until dismissed.
>
> ── Deduplication ─────────────────────────────────────────────────────────────
>   Each member document tracks `renewalReminderSentAt` (ISO string).
>   The job skips any member where that field was set within the last 25 days,
>   making it safe to run once or twice a month without double-sending.
>
> ── In-app notification ───────────────────────────────────────────────────────
>   For every email sent, an upsert is performed on the `member_notifications`
>   collection (keyed on memberId + type + seasonYear).  A dismissed or
>   already-seen notification is NOT overwritten — a new one is only inserted
>   when none exists for the current se

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun`, `force`, `clubId`, `windowDays` |
| Source | `app/api/cron/membership-renewal-reminder/route.ts` |

## `GET` /api/cron/notifications

> GET /api/cron/notifications
>
> Hourly job: brings the notifications of everyone who has email, SMS or WhatsApp switched on up to date, so those messages
> go out even if the member hasn't opened the app. (In-app-only members are refreshed when they open the app.)
> The stalest members go first and a time budget stops the run cleanly, so a big club simply takes a few runs.
>
> It also publishes scheduled Facebook page posts that have come due.
>
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=. 401 if wrong, 503 if CRON_SECRET isn't set.
> Params: ?limit=<n> (default 300), ?budgetSeconds=<n> (default 45), ?dryRun=true (just counts who would be refreshed)

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `limit`, `budgetSeconds`, `dryRun` |
| Source | `app/api/cron/notifications/route.ts` |

## `GET` /api/cron/operational-retention

> GET /api/cron/operational-retention — clears resolved problem reports older than the retention period.
> Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=. ?dryRun=true only counts.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun` |
| Source | `app/api/cron/operational-retention/route.ts` |

## `GET` /api/cron/scheduled-report-emails

> GET /api/cron/scheduled-report-emails
>
> Sends the reports administrators have scheduled: builds each due report, saves it, makes a private view-only link that
> expires, and emails the link to the people listed. Weekly goes on Monday and monthly on the 1st (Brisbane); a day the job
> missed is made up. Each schedule sends once per period. A report that fails is retried the next day.
>
> Query: ?secret=CRON_SECRET (or Bearer) · ?dryRun=true

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun` |
| Source | `app/api/cron/scheduled-report-emails/route.ts` |

## `GET` /api/cron/seasonal-registration-reminder

> GET /api/cron/seasonal-registration-reminder
>
> Seasonal re-registration reminder cron job (R6).
>
> ── What it does ──────────────────────────────────────────────────────────────
>   Finds members who held an approved seasonal role (player, member, coach,
>   etc.) in the most-recent completed/current season and have NOT yet
>   submitted a role-request for the upcoming season.  Sends a reminder email
>   via Resend and logs each send to the `reminder_log` collection so the job
>   is safe to run repeatedly without double-sending.
>
> ── Trigger ───────────────────────────────────────────────────────────────────
>   Called by an external scheduler (Vercel Cron, cron-job.org, GitHub Actions,
>   etc.) with:
>     ?secret=CRON_SECRET          Auth — matches CRON_SECRET env var
>     ?weeks=6|2                   Which reminder wave to process:
>                                    6 → 35–49 days before season start
>

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `weeks`, `dryRun`, `force`, `associationId` |
| Source | `app/api/cron/seasonal-registration-reminder/route.ts` |

## `GET` /api/cron/sponsor-renewal-reminders

> GET /api/cron/sponsor-renewal-reminders
>
> Tells a club's or association's administrators (and the sponsor's own contact, when one was entered) that a booked sponsor
> placement is ending: once within a month, and again within a week. Deduped per booking, reminder and address in
> reminder_log { type: "sponsor_renewal" }.
>
> Query: ?secret=CRON_SECRET (or Bearer) · ?dryRun=true

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun` |
| Source | `app/api/cron/sponsor-renewal-reminders/route.ts` |

## `GET` /api/cron/weekly-digest

> GET /api/cron/weekly-digest
>
> W6 — Weekly association digest email.
>
> - Opt-in via `communication_hub_settings.weeklyDigestEnabled`
> - Deduped via `reminder_log` with { type: "weekly_digest", associationId, weekKey, memberId }
>
> Query params:
>   ?secret=CRON_SECRET   (or Bearer auth)
>   ?dryRun=true
>   ?associationId=bha    (optional: single association)

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret`, `dryRun`, `associationId` |
| Source | `app/api/cron/weekly-digest/route.ts` |

## `GET` /api/cron/weekly-fan-tips

> Weekly fan tips email (B3). Secure with CRON_SECRET (Authorization: Bearer or ?secret=).

| | |
|---|---|
| Access | Cron secret (CRON_SECRET) |
| Query parameters | `secret` |
| Source | `app/api/cron/weekly-fan-tips/route.ts` |

