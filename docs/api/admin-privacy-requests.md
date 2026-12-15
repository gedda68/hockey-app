# API: admin / privacy / requests

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/privacy-requests

> /api/admin/privacy-requests
>   GET   the queue of privacy requests you may handle (?status=open|closed|all, ?type=)
>   POST  log a request that arrived another way (email, phone, in person, post, or a parent asking for a child)
> The 30-day clock starts when the request was received, not when it was logged, so a received date up to 60 days
> back can be entered.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Query parameters | `status`, `type` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/privacy-requests/route.ts` |

## `GET | PATCH` /api/admin/privacy-requests/{id}

> /api/admin/privacy-requests/[id]
>   GET    the request, with its clock, history and (for erasure) the plan
>   PATCH  { action, method?, note?, reason?, ground? }
>            verify_identity | extend | prepare_erasure | approve_erasure | complete | refuse | withdraw
> Erasure is prepared by one administrator and approved by a different association or platform administrator.
> Approving carries it out; the plan is re-checked at that moment.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/privacy-requests/[id]/route.ts` |

## `GET` /api/admin/privacy-requests/{id}/export

> GET /api/admin/privacy-requests/[id]/export
> A copy of a person's information for an access request that was logged on their behalf. Only after identity is
> confirmed, and every download is written to the request's history and the change log.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `id` |
| Source | `app/api/admin/privacy-requests/[id]/export/route.ts` |

