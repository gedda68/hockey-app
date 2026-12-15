# API: admin / rep / fees

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PATCH` /api/admin/rep-fees

> GET  — aggregate all nomination fee records from member feeHistory for a season
> PATCH — update a specific fee record on a member (mark paid, waive, etc.)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.payments` |
| Access-matrix area | `fees GET`, `fees PATCH` |
| Query parameters | `season`, `status`, `ageGroup` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/rep-fees/route.ts` |

