# API: admin / roles

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/roles/expire

> POST /api/admin/roles/expire
>
> Scans all member role assignments and marks those where expiresAt < now
> as active: false. This is the proactive cleanup step — the session/login
> already filters expired roles out of JWTs, but the DB records remain
> active:true until this runs.
>
> Scope: super-admin only (or association-admin for their association's clubs).
>
> Body (optional):
>   { dryRun?: boolean }  — if true, returns what would be changed without writing
>
> Response:
>   { deactivated: number, dryRun: boolean, details: DeactivatedRole[] }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `roles POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/roles/expire/route.ts` |

## `GET` /api/admin/roles/expiring

> GET /api/admin/roles/expiring
>
> Returns role assignments that are expiring soon or already expired,
> scoped to what the calling admin can see.
>
> Query params:
>   days?     — warn window in days (default 60)
>   clubId?   — filter to a specific club (super-admin / assoc-admin only)
>   assocId?  — filter to a specific association's clubs
>   format?   — "json" (default) | "csv"  — CSV triggers a file download
>
> JSON response:
>   {
>     expiringSoon: RoleExpirySummary[]
>     expired: RoleExpirySummary[]
>     totalExpiringSoon: number
>     totalExpired: number
>   }
>
> CSV response:
>   Attachment download — "role-expiry.csv"
>   Columns: status, memberId, memberName, email, role, roleLabel, scopeId,
>            scopeName, seasonYear, expiresAt, daysUntilExpiry

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.manage` |
| Access-matrix area | `roles GET` |
| Query parameters | `days`, `clubId`, `assocId`, `format` |
| Source | `app/api/admin/roles/expiring/route.ts` |

## `POST` /api/admin/roles/expiry-reminder

> POST /api/admin/roles/expiry-reminder
>
> Bulk-sends seasonal re-registration reminder emails for a caller-supplied
> list of role-expiry rows.  Used by the /admin/role-expiry dashboard's
> "Send Reminder" action — both the per-row button and the bulk-select flow.
>
> ── Auth ──────────────────────────────────────────────────────────────────────
>   Requires `registration.manage` permission (club-admin, registrar,
>   assoc-admin, assoc-registrar, super-admin).
>
> ── Why rows are caller-supplied ─────────────────────────────────────────────
>   The dashboard already has the expiry data in memory from its GET
>   /api/admin/roles/expiring call.  Passing the rows avoids a redundant DB
>   round-trip and lets the UI send only the rows the admin has selected.
>
> ── Email template ────────────────────────────────────────────────────────────
>   Re-uses `buildSeasonalRegistrationReminderEmail` from R6.
>   `weeksLabel` i

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.manage` |
| Access-matrix area | `roles POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/roles/expiry-reminder/route.ts` |

