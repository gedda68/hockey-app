# API: admin / role / requests

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/role-requests

> GET /api/admin/role-requests
>
> List role requests visible to the authenticated admin.
> Scope rules:
>   super-admin        → sees everything
>   association-admin  → sees requests for their association + all clubs within it
>   club-admin         → sees requests scoped to their club only
>   assoc-registrar    → same as association-admin (registrations focus)
>   registrar          → same as club-admin
>
> Query params (all optional):
>   status   — filter by status (pending_payment | awaiting_approval | approved | rejected | withdrawn)
>   scopeId  — filter by specific club/association id
>   role     — filter by requested role
>   season   — filter by seasonYear
>   page     — pagination (default 1)
>   limit    — page size (default 20, max 100)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.manage` |
| Access-matrix area | `roles GET` |
| Query parameters | `status`, `scopeId`, `role`, `season`, `page`, `limit` |
| Source | `app/api/admin/role-requests/route.ts` |

## `GET | PATCH` /api/admin/role-requests/{requestId}

> /api/admin/role-requests/[requestId]
>
> PATCH — update a request:
>   action: "approve"        → approve, write RoleAssignment, mark approved
>   action: "reject"         → reject with mandatory reviewNotes
>   action: "record_payment" → record fee payment, advance to awaiting_approval
>   action: "withdraw"       → requester or admin cancels the request
>
> GET — fetch a single request by requestId (for the detail/review modal).
>
> Scope enforcement:
>   Only admins whose scope covers the request's scopeId may act on it.
>   super-admin can act on everything.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.manage` |
| Access-matrix area | `roles GET`, `roles PATCH` |
| Path parameters | `requestId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/role-requests/[requestId]/route.ts` |

