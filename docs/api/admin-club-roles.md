# API: admin / club / roles

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | PUT | DELETE` /api/admin/club-roles

> CRUD operations for club roles

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Access-matrix area | `roles POST`, `roles PUT`, `roles DELETE` |
| Scope check | club must be within the caller's reach |
| Query parameters | `activeOnly`, `category`, `clubId`, `roleId` |
| Audit log | No |
| Source | `app/api/admin/club-roles/route.ts` |

