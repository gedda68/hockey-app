# API: admin / club / health

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/club-health

> GET /api/admin/club-health[?clubId=]
> A club's data-quality report: what's missing or wrong on member records, teams and incident reports.
> Needs read access to Reports (matrix) or a club-running login role.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Query parameters | `clubId` |
| Source | `app/api/admin/club-health/route.ts` |

