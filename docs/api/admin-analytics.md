# API: admin / analytics

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/analytics

> Real member/player analytics with breakdown by gender, age group, role, and time.
>
> GET /api/admin/analytics?scope=association&scopeId=xxx&season=2026
>
> Scope can be:
>   "global"       — all data (super-admin)
>   "association"  — scoped to one association + its child clubs
>   "club"         — scoped to one club

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET` |
| Query parameters | `scope`, `scopeId`, `season`, `historic` |
| Source | `app/api/admin/analytics/route.ts` |

