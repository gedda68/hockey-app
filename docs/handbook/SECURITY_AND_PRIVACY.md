# Security and privacy

Version 1.0, December 2026. This describes how the system is built to protect people and their information, and what administrators must do to keep that true. It is a technical description, not legal advice.

## 1. Principles

1. **Least access, checked on the server.** The screens hide what a person may not do, but every API route checks again. Hiding a button is never the protection.
2. **Each organisation sees only its own data.** Associations, clubs and teams are separate tenants. Queries carry the owner, and routes check that the thing being touched is inside the caller's organisations.
3. **Children first.** Under-18s have extra rules throughout (section 6).
4. **Record who did what.** Writes are audited (section 7).
5. **Keep only what is needed.** Retention, de-identification and a data map (section 8).

## 2. Signing in

| Control | How it works |
|---|---|
| Session | A signed token (JWT) in an HTTP-only cookie named `__Host-session` in production. Lasts 12 hours by default, longer only if the person chooses "remember me". Host-only, so a cookie from one subdomain is never sent to another. |
| Passwords | Stored hashed, never returned by any API. Reset by a one-time emailed link; a "password changed" email is sent after every change. |
| Lock-out | Five wrong passwords lock a login for 15 minutes; each further lock lasts longer (30 minutes, 1 hour, 4 hours, 24 hours). Failures an hour apart don't add up. The rule is the same for names that do not exist, so a lock cannot be used to discover which logins exist. |
| Two-step verification | Authenticator app or emailed code, with ten one-time backup codes. Setup is under the person's account page. |
| Single sign-on | Optional OpenID Connect (`OIDC_*` settings). |
| Auth events | Sign-ins, failures, lock-outs and changes are written to `auth_events`. |

`JWT_SECRET` (and `SESSION_SECRET`, `AUTH_SECRET`) sign sessions. Use a different value in the training site so a login on one never works on the other.

## 3. Access control

Described fully in [the architecture guide](ARCHITECTURE_AND_DATA_MODEL.md#5-roles-and-access). In short, an action needs (a) a role permission, (b) the association's access-matrix level for that area, and (c) the target inside the caller's organisations.

Three automated tests protect this: every write route must carry an area guard or be on a reviewed exception list; every route using an area guard must also check scope; and every mutating route must be audited. Adding an unguarded write route fails the build.

**Checks administrators should do**
- Review who holds association-admin and club-admin roles each season; use the role-expiry reminders.
- Keep the number of super-admins to the minimum needed.
- Use the matrix to give read-only access to people who only need to look. Read-only viewers don't see add or edit buttons.

## 4. Protecting data

| Data | Protection |
|---|---|
| Identity numbers (for example working-with-children check numbers) | AES-256-GCM, field by field, key `FIELD_ENCRYPTION_KEY` (32+ characters). Admin screens show only the last four characters. Rotate by moving the old key to `FIELD_ENCRYPTION_KEY_PREVIOUS`. Without a key, values are stored unencrypted, so set the key before entering real data. |
| Chat messages | AES-256-GCM with a key per group derived from `CHAT_ENCRYPTION_KEY`, bound to the group and message so they cannot be moved. This protects the database and backups; it is not end-to-end, because coaches, guardians and administrators must be able to moderate a children's chat. Without the key, chat refuses to send. |
| In transit | HTTPS everywhere (Vercel). |
| Uploads | The real file type is read from the first bytes (never the browser's claim or the file name); SVG is refused because it can carry script; folder names are restricted so they cannot climb out of the uploads folder. Only public-site content is served to anyone. |
| Payments | Card details never touch this system. Stripe and PayPal handle them; webhooks are verified with `STRIPE_WEBHOOK_SECRET`. |
| Secrets | In Vercel environment variables only, never in the repository. |

## 5. Public information

The public websites show only what is public by design.
- **Public search returns public records only.** A person who has not made their record public is not found.
- **Site statistics are daily counts only.** No individual visitor is tracked.
- **Card reasons stay private.** Public pages show only counts of cards, never the reason.
- **Player pages** have no share button.
- Public club pages look the same whether or not the visitor is signed in.

## 6. Children and young people

- Under-18s have no public profile link and are not found by public search.
- Their details are visible to staff only through roles that need them, and a role marked "Blue Card" is inactive until the holder has a valid check.
- A guardian acts for a child, and consents (photos and media, and others) are recorded per child in `guardian_consents`.
- Chat for under-16s needs a guardian on record who can be invited with them.
- **Representative teams:** everyone selected in a published rep team has a bio on the public selected-teams page, including under-18s. The bio contains no private information. A photo is shown only with consent (the adult's own setting, or the guardian's photos-and-media consent for a child); otherwise initials are shown.
- Following and sharing are restricted for children.
- Umpire and mentor reports are visible only to their author, the person reported on (mentor feedback), and officiating managers; they should not contain children's personal details beyond what is needed.

## 7. Audit and monitoring

- `platform_audit_log` records every audited write: who, what, which organisation, a short summary, and before/after where useful. Each organisation can see its own history.
- `member_audit_log` and `member_change_logs` record changes to people's records. Exports are logged too.
- `notification_deliveries` records what was sent, on which channel, and whether it worked.
- Public and admin telemetry (`lib/observability`) records page and error rates without personal data.
- Rate limiting on sign-in routes is in memory per instance. For several instances, move it to a shared store.

## 8. Privacy rights, retention and breaches

The privacy engine (`lib/privacy/`) is designed to the strictest common ground of the Australian Privacy Act (APP 11, 12, 13), the EU and UK GDPR, and similar laws.

| Topic | What the system does |
|---|---|
| Requests | A person can ask for a copy of their data, a correction, erasure, restriction, or to stop marketing. Each is logged with a due date: 30 days to answer, one 30-day extension for complex requests, no fee, identity checked, a stated reason if refused. |
| Who handles them | Super-admin, association-admin, club-admin and registrar log and work requests for their own organisation. **Erasure needs a second person** (super-admin or association-admin) to approve, because it cannot be undone. |
| Data map | `lib/privacy/dataMap.ts` lists every collection that holds personal data and what happens to it on export and on erasure (delete, anonymise, or retain with a stated reason such as law or safety). A coverage report (`npm run privacy:coverage`) lists any collection holding member ids that is missing from the map. |
| Retention | Seven years after a membership ends, a record is put forward for anonymising. Closed request records are kept three years as proof of handling, then deleted. Chat and expired notifications are cleaned by the daily retention crons. |
| Breaches | `privacy_incidents` is a register with the clocks that matter: assess within 30 days (Australia's Notifiable Data Breaches scheme), notify the regulator within 72 hours where GDPR applies. Breaches involving children, health, financial, credentials or safeguarding data are treated as higher harm. A decision that nothing needs reporting is reviewed by a second administrator. |

## 9. Safe changes and environments

- **Training site.** A separate deployment and database (`APP_MODE=training`) with invented people, where staff practise. It refuses to start unless the database name contains `training` or `sandbox`, sends nothing (messages are kept in `training_outbox`), and only uses the pretend card flow.
- **Never run seed, demo, reset, backfill or clean-up scripts against the live database.** They are for the training database or a local one.
- **Feature switches.** `FEATURE_DISABLE_*` variables turn off destructive fixture regeneration without a deploy.
- **Pull requests only.** Every change goes through a pull request with type-checking, lint, tests and an accessibility check passing before merge.

## 10. Known gaps and recommendations

| Gap | Recommendation |
|---|---|
| Security headers are set (`lib/security/headers.ts`), but the content security policy is report-only. | Search the Vercel logs for `[csp]` lines (browsers report what they would block to `/api/public/csp-report`), tighten the policy, then enforce it. The policy allows inline scripts today. |
| Sign-in rate limiting is per instance. | Use a shared store (Upstash Redis) when running more than one instance. |
| Identity-number encryption is optional until the key is set. | Make the key mandatory in production and add a startup check. |
| Public routes are many (the API reference lists them). | Review the "Public (no sign-in)" routes in `docs/api` each quarter to confirm each should be public. |
| Backups depend on the database host's settings. | Confirm point-in-time restore is on and test a restore twice a year (see the operations guide). |
| No external penetration test has been done. | Commission one before the next season launch. |

## 11. If something goes wrong

1. **Suspected breach:** record it straight away under Privacy incidents (the clocks start when you become aware). Contain it (reset credentials, remove access), then follow the assessment steps in the register.
2. **Lost device or leaked password:** reset the password and check `auth_events` for that login.
3. **Wrong person sees something:** treat it as a possible breach, and tell the privacy officer (`PRIVACY_OFFICER_EMAIL`).
4. **Report a vulnerability:** send details privately to the platform owner; do not post it publicly.
