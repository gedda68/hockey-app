# API: admin / season / locks

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | PUT` /api/admin/season-locks

> GET/PUT/POST /api/admin/season-locks?scopeType=club|association&scopeId=
> The optional year-end lock for the club or association the signed-in person runs.
> GET  the seasons (this year and its neighbours, plus any already set up) and their lock state
> PUT  { season, areas[], closeOn?, note? } choose what to close and when (nothing closes until a date arrives or someone locks it)
> POST { season, action: "lock" | "reopen", reason? } close it now, or reopen it (a reason is required and kept in the history)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings GET`, `settings PUT`, `settings POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/season-locks/route.ts` |

