# API: admin / problem / reports

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PATCH` /api/admin/problem-reports

> GET/PATCH /api/admin/problem-reports?scopeType=club|association&scopeId=
> Problems reported from the club's or association's pages.
> GET   the latest reports (newest first), with counts by status
> PATCH { reportId, status: new|seen|resolved, note? }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings GET`, `settings PATCH` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/problem-reports/route.ts` |

