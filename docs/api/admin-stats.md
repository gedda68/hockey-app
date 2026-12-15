# API: admin / stats

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/stats

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `reports POST` |
| Scope check | club, association must be within the caller's reach |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/stats/route.ts` |

