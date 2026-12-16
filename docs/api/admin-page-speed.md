# API: admin / page / speed

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/page-speed

> GET /api/admin/page-speed?days=7 — real visitors' page timings against the speed budget, per page. Super-admin only.

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `days` |
| Source | `app/api/admin/page-speed/route.ts` |

