# API: admin / accounts

9 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/accounts

> GET /api/admin/accounts — the logins an administrator may see (their own organisation and everything below
> it), what they may do to each, and the clean-up lists: members without a login, logins to link, leavers.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `q`, `deleted` |
| Source | `app/api/admin/accounts/route.ts` |

## `POST` /api/admin/accounts/action

> POST /api/admin/accounts/action — restrict, disable, delete (logical), restore, reset password, edit,
> unlink. Every action is checked against the hierarchy and written to the auth_events log.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/admin/accounts/action/route.ts` |

## `GET` /api/admin/accounts/events

> GET /api/admin/accounts/events — the sign-in and account activity log, for reporting. Administrators see
> events about people in their own organisation and below; a super admin sees everything.
> Filters: type, q (name/username), from, to (ISO dates), limit (max 1000). ?format=csv downloads a CSV.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `type`, `q`, `from`, `to`, `limit`, `format` |
| Source | `app/api/admin/accounts/events/route.ts` |

## `GET | POST` /api/admin/accounts/handover

> /api/admin/accounts/handover
>   GET   handovers you are part of or oversee, the organisations you may hand over, and who could take over each
>   POST  { orgKind, orgId, toUserId, fromUserId?, reason? }  ask someone to take over as administrator

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/accounts/handover/route.ts` |

## `PATCH` /api/admin/accounts/handover/{id}

> PATCH /api/admin/accounts/handover/[id]
>   { action: "accept" | "decline" | "cancel" }                the person asked, or whoever started it
>   { action: "tick", key, done }                              tick an item off the hand-back checklist

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/accounts/handover/[id]/route.ts` |

## `POST` /api/admin/accounts/invite

> POST /api/admin/accounts/invite — give a member their login on first need (registration, a payment, an
> invite). One login per member; a junior under the login age has none: a guardian's login acts for them.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/admin/accounts/invite/route.ts` |

## `POST` /api/admin/accounts/link

> POST /api/admin/accounts/link — attach a staff login to the member record of the same person, so one login
> carries both their staff roles and their personal screens. A person decides each link; it is logged.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/admin/accounts/link/route.ts` |

## `POST` /api/admin/accounts/org-admins

> POST /api/admin/accounts/org-admins — super admin only. Creates an administrator login for every association
> and club that has none. Returns the temporary passwords ONCE; they are not stored in readable form.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/admin/accounts/org-admins/route.ts` |

## `GET | PUT` /api/admin/accounts/settings

> GET/PUT sign-in settings (idle time-out 1-60 minutes, junior login age). Super admin only to change.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/admin/accounts/settings/route.ts` |

