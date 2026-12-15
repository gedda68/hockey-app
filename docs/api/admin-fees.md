# API: admin / fees

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/fees

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.fees` |
| Access-matrix area | `fees GET`, `fees POST` |
| Scope check | association, club must be within the caller's reach |
| Query parameters | `ownerType`, `ownerId` |
| Audit log | No |
| Source | `app/api/admin/fees/route.ts` |

