# API: admin / divisions

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/divisions

> Get divisions by category from database

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `competitions GET`, `competitions POST` |
| Query parameters | `category` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/divisions/route.ts` |

