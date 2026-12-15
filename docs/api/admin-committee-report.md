# API: admin / committee / report

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/committee-report

> GET /api/admin/committee-report?scope=club|association|global&scopeId=&season=2026[&format=csv]
> Registration trends, retention, participation by age and gender, officials and schools.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET` |
| Query parameters | `scope`, `scopeId`, `season`, `format` |
| Source | `app/api/admin/committee-report/route.ts` |

