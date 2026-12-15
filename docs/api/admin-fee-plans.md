# API: admin / fee / plans

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/fee-plans

> GET  /api/admin/fee-plans   → the club's payment plans (requests, active, recently finished) with progress
> POST /api/admin/fee-plans   { action: "start" | "approve" | "decline" | "cancel" | "record", ... }
>   start:   { payerId, count, frequency, firstDue, paymentIds? }
>   approve: { planId, count, frequency, firstDue }
>   record:  { planId, n, method, note? }   (an instalment was received)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/fee-plans/route.ts` |

