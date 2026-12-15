# API: admin / coach / analytics

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/coach-analytics

> POST /api/admin/coach-analytics
>
> Upsert a coach_team_analytics row (season rollup). Requires team roster permission
> and club resource access.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit`, `team.roster` |
| Access-matrix area | `training POST` |
| Scope check | club must be within the caller's reach |
| Body validated by | `BodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/coach-analytics/route.ts` |

