# API: admin / members

8 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/members

> Members API - List and Create

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view`, `member.create` |
| Access-matrix area | `members GET`, `members POST` |
| Scope check | club must be within the caller's reach |
| Query parameters | `limit`, `offset`, `page`, `sort`, `dir`, `clubId`, `associationId`, `status`, `membershipType`, `role`, `search` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/members/route.ts` |

## `GET | PUT | DELETE` /api/admin/members/{id}

> Members API - Get, Update, Delete individual member

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view`, `member.edit`, `member.delete` |
| Access-matrix area | `members GET`, `members PUT`, `members DELETE` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/members/[id]/route.ts` |

## `GET` /api/admin/members/{id}/data-export

> GET /api/admin/members/[id]/data-export
> J4 — Subject-access style JSON bundle (no passwords / secrets).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view` |
| Access-matrix area | `members GET` |
| Path parameters | `id` |
| Source | `app/api/admin/members/[id]/data-export/route.ts` |

## `GET` /api/admin/members/{id}/history

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view` |
| Access-matrix area | `members GET` |
| Path parameters | `id` |
| Source | `app/api/admin/members/[id]/history/route.ts` |

## `POST` /api/admin/members/{id}/notify-fee-due

> POST /api/admin/members/[id]/notify-fee-due
> J1 — Send a payment-due reminder email to the member (Resend).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.manage` |
| Access-matrix area | `members POST` |
| Path parameters | `id` |
| Body validated by | `BodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/members/[id]/notify-fee-due/route.ts` |

## `POST` /api/admin/members/{id}/playing-history

> POST /api/admin/members/[id]/playing-history
>
> Append a playing-history event (ledger row). Requires club access for the member.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.edit` |
| Access-matrix area | `members POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Body validated by | `BodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/members/[id]/playing-history/route.ts` |

## `POST` /api/admin/members/{id}/set-auth

> Admin endpoint to create, reset, or update auth credentials for a member.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.edit` |
| Access-matrix area | `members POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/members/[id]/set-auth/route.ts` |

## `POST` /api/admin/members/bulk-auth

> Bulk-provision login accounts for members who don't yet have one.
> Supports dryRun mode to preview what would be created.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.edit` |
| Access-matrix area | `members POST` |
| Scope check | club must be within the caller's reach |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/members/bulk-auth/route.ts` |

