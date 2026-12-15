# API: admin / audit

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/audit

> GET /api/admin/audit?associationId=&clubId=&entityType=&actor=&from=&to=&before=&limit=
> The change history: who changed what, when, in which organisation. Scoped to the caller (see historyQuery).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.manage`, `association.view`, `club.view` |
| Query parameters | `associationId`, `clubId`, `entityType`, `actor`, `from`, `to`, `before`, `limit` |
| Source | `app/api/admin/audit/route.ts` |

