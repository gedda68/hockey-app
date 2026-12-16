# Administration and operations guide

Version 1.0, December 2026. For the people who run the platform: deploying, configuring, scheduling, backing up and supporting it. The security rules in [Security and privacy](SECURITY_AND_PRIVACY.md) apply to everything here.

## 1. Environments

| Environment | Purpose | Database | Messages |
|---|---|---|---|
| Live | The real association sites | `hockey-app` (`DB_NAME`) | Sent for real |
| Training | Staff practise nominations, draws, registrations, transfers | A separate database whose name contains `training` or `sandbox`, with `APP_MODE=training` | Never sent; kept in `training_outbox` (`/admin/training-outbox`) |
| Preview | One per pull request on Vercel, for checking a change | Whatever its variables point to. Do not point previews at the live database for testing writes. | |
| Local | Development on a laptop (`npm run dev`) | A local or training database | |

The training site refuses to start with the live database name. Details and set-up steps are in [docs/TRAINING_ENVIRONMENT.md](../TRAINING_ENVIRONMENT.md).

**Hard rule:** never run seed, demo, reset, backfill or clean-up scripts against the live database. They are meant for training or local copies.

## 2. Configuration

All settings are environment variables in Vercel (Project, Settings, Environment Variables). `.env.example` lists every one with comments. Names only here; never put values in the repository, chat, tickets or documents.

### Required for any deployment
| Variable | What it does |
|---|---|
| `MONGODB_URI`, `DB_NAME` | Database connection and database name |
| `JWT_SECRET` (and `SESSION_SECRET`, `AUTH_SECRET` where set) | Signs sign-in sessions. Generate with `openssl rand -hex 32`. Different per environment. |
| `NEXT_PUBLIC_APP_URL` | Used in email links |
| `NEXT_PUBLIC_PORTAL_ROOT_DOMAIN` | Root domain for association and club subdomains |
| `CRON_SECRET` | Lets scheduled jobs run. If it is missing, every cron returns 503. |

### Needed before real data is entered
| Variable | What it does |
|---|---|
| `FIELD_ENCRYPTION_KEY` | Encrypts identity numbers. Without it they are stored in plain text. |
| `CHAT_ENCRYPTION_KEY` | Encrypts chat. Without it chat will not send. |
| `PRIVACY_OFFICER_EMAIL` | Who privacy requests and incidents are addressed to |

### Optional features
| Feature | Variables |
|---|---|
| Email | `RESEND_API_KEY`, `EMAIL_FROM` |
| SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` |
| WhatsApp ("social" channel) | `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG` |
| Web push | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `WEB_PUSH_CONTACT` |
| Card payments | `PAYMENT_GATEWAY_MODE` (`simulate`, `stripe` or `none`), `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENV` |
| Single sign-on | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI`, `OIDC_SCOPE`, `OIDC_AUDIENCE`, `NEXT_PUBLIC_SSO_BUTTON`, `SSO_AUTO_REDIRECT` |
| Facebook page posting | `SOCIAL_TOKEN_KEY` |
| File uploads | `BLOB_READ_WRITE_TOKEN` (Vercel Blob store) |
| Live match feed | `MATCH_INGEST_TOKEN` |
| Address lookup | `AUSPOST_API_KEY` |
| Switch off risky bulk actions | `FEATURE_DISABLE_LEAGUE_FIXTURE_BULK_REPLACE`, `FEATURE_DISABLE_REP_TOURNAMENT_FIXTURE_REPLACE`, `FEATURE_DISABLE_REP_TOURNAMENT_KNOCKOUT_GENERATE` |

**Rotating a key.** For `FIELD_ENCRYPTION_KEY` and `CHAT_ENCRYPTION_KEY`, put the new value in the main variable and move the old one to the matching `_PREVIOUS` variable (comma separated if several). Old data still opens; new data uses the new key. Remove the old key only after all data has been re-saved.

## 3. Deploying

1. Work on a branch; open a pull request against `master`.
2. CI runs type-checking, lint, the full Vitest suite and an accessibility check (the `Gate` job). A Vercel preview is built.
3. Merge by squash once all checks pass. Vercel deploys `master` to live.
4. The API reference in `docs/api` is checked by a test; if you add or change a route, run `npm run docs:api` and commit the result.
5. If a deployment goes wrong, use Vercel's "Instant Rollback" on the previous deployment, then fix forward.

Locally: `npm install`, copy `.env.example` to `.env.local`, `npm run dev`. Use `bha.localhost:3001` style addresses to see an association's site. CI uses pnpm 9 and Node 20.

## 4. Database

- **Indexes.** After adding collections or new query fields, run `npm run setup:indexes` against the target database.
- **Scoping check.** `npm run check:scoping` finds records that have lost their owning association or club.
- **Privacy coverage.** `npm run privacy:coverage` lists collections that hold member ids but are missing from the privacy data map. Run it whenever a new collection holds personal data.
- **Backups.** Use MongoDB Atlas continuous backup with point-in-time restore. Targets to record in your own runbook: recovery point (how much data you can lose) and recovery time (how long a restore takes). **Test a restore into a scratch database at least twice a year**, and after any major change.
- **Restoring one record.** Restore a backup into a scratch database, copy the record across, and note it in the audit trail by hand.

## 5. Scheduled jobs

Defined in `vercel.json`; each is a `GET` under `/api/cron/` protected by `CRON_SECRET`. Times are UTC.

| Job | When | What it does |
|---|---|---|
| `admin-handover-reminders` | daily 17:20 | Reminds organisations whose admin roles are about to expire |
| `events-complete` | daily 14:15 | Marks past events complete |
| `archive-reports` | 1st to 5th of month, 18:00 | Archives monthly reports |
| `exemption-retention` | daily 16:30 | Removes expired selection-exemption evidence |
| `operational-retention` | daily 17:15 | Clears resolved problem reports older than 12 months (`?dryRun=true` only counts). The full schedule of what is kept is at `/admin/retention` |
| `chat-retention` | daily 16:45 | Removes chat past its retention period; also runs privacy housekeeping |
| `notifications` | daily 20:00 | Works out and sends member notifications |
| `weekly-digest` | daily 21:00 | Weekly member digest (once per person per week, where an association has switched it on) |
| `admin-weekly-digest` | Sundays 20:00 (Monday morning in Brisbane) | Weekly email to administrators of what needs attention (where switched on) |
| `sponsor-renewal-reminders` | daily 22:30 | Emails administrators, and the sponsor's contact if entered, when a booked sponsor placement ends within a month and again within a week |
| `scheduled-report-emails` | daily 21:00 | Sends reports administrators have scheduled: weekly on Monday, monthly on the 1st (Brisbane). Each send saves a fresh copy and emails a private, expiring, view-only link |
| `membership-renewal-reminder` | daily 22:00 | Renewal reminders |
| `seasonal-registration-reminder?weeks=6` and `?weeks=2` | daily 01:00 and 01:15 | Re-registration reminders |
| `fine-reminders` | daily 23:40 | Overdue fine reminders |
| `affiliation-reminders` | daily 23:50 | Club affiliation reminders |

All support `?dryRun=true` where they send messages, and several accept `?associationId=` to test for one association. To run one by hand: call it with the header `Authorization: Bearer <CRON_SECRET>`. A job that sends mail is de-duplicated through `reminder_log`, so running it twice does not double-send.

## 6. Setting up a new association

1. Create the association (parent if it sits under another), with its portal slug, logo and colours.
2. Give an association administrator a login (`/admin/admin-handover`); they take it from there.
3. Add or import clubs; each club gets a club administrator the same way.
4. Set the access matrix for the association's roles.
5. In the association's communications settings, switch on the digests it wants, and add the organisation's contact details.
6. Create seasons, competitions and venues, then teams and fixtures.
7. Use the **club support view** (Clubs, Support view) to check each club's setup: logo, colours, contact, ground, teams and at least one administrator.

## 7. Supporting users

| Question | Where to look |
|---|---|
| "I can't sign in" | Account may be locked (15 minutes to 24 hours after five wrong passwords) or the email may differ from the login. Check `auth_events`. Reset the password from the account actions. |
| "I can't see my club's data" | Check their role, the matrix level for that area, and that they are in the right context (club versus association). |
| "A result is wrong" | Disputes: `result_disputes`. Corrections go through the match events editor and are audited. |
| "We didn't get an email" | `notification_deliveries` shows sent or failed per channel; also check the person's notification preferences and the provider dashboard. |
| "Who changed this?" | The audit trail for the association or club, or `platform_audit_log`. |
| "A club needs help" | Open its **support view** for setup gaps, administrators, overdue items and recent changes. |
| "Can I remove this person?" | Don't delete. Deactivate, or lodge an erasure request through the privacy screens, which needs a second approver. |

## 8. Routine checklist

**Weekly:** read the admin digest; clear results waiting for approval and overdue umpire reports; check cron runs in Vercel logs show no failures.

**Monthly:** review privacy requests and their due dates; review privacy incidents; check unused admin accounts.

**Each season:** season roll-over; review role holders and expiry; review the access matrix; run `setup:indexes`, `check:scoping` and `privacy:coverage`; test a database restore; review the list of public routes in `docs/api`.

**Before a launch:** confirm `FIELD_ENCRYPTION_KEY`, `CHAT_ENCRYPTION_KEY`, `CRON_SECRET` and `PRIVACY_OFFICER_EMAIL` are set in live; confirm the payment mode; send a test email, text and push to yourself.

## 9. Monitoring and incidents

- **Where to look:** Vercel logs (runtime errors, cron results), MongoDB Atlas (performance and alerts), Resend and Twilio dashboards (bounces, delivery), Stripe dashboard (payments and webhooks).
- **Alert on:** a rise in 5xx responses, failed cron jobs, email bounce or complaint rates, and failed Stripe webhooks.
- **Outage:** check Vercel status and the latest deployment; roll back if the problem began with a deploy; if the database is the cause, check Atlas. Tell affected associations what is known and when you will update them.
- **Data problem:** stop the cause first, then see "If something goes wrong" in the security guide before fixing records.

## Page speed budget

- **What it measures:** about one visitor in five sends five timings (main content shows, responds to taps, layout stays put, first paint, server response) to `/api/public/web-vitals`. They are stored as daily counts per page pattern (`web_vitals_daily`); no visitor id, address or query string is kept.
- **Where to read it:** `/admin/page-speed` (super-administrator) shows each page's 75th percentile against Google's limits: LCP 2.5 s, INP 200 ms, CLS 0.1, FCP 1.8 s, TTFB 0.8 s. Amber is "needs work", red is "over budget".
- **Shipped images:** a test fails if an image over 1 MB is added under `public/`. Shrink it (aim for under 300 KB), or store uploads in Vercel Blob instead of in the repository. Existing large files are listed in `__tests__/lib/shippedAssetBudget.test.ts` and the list should only shrink.
