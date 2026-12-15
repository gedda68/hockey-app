# API: admin / fee / settings

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/fee-settings

> GET/PUT /api/admin/fee-settings → payment terms (days until a fee is overdue) and the family-discount rules for the club.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees PUT` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/fee-settings/route.ts` |

