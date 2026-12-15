# API: admin / users

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/users

> User management API with username generation

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.users` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/users/route.ts` |

## `GET | PUT | PATCH` /api/admin/users/{userId}

> User detail and update API

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.users` |
| Path parameters | `userId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/users/[userId]/route.ts` |

## `GET | POST` /api/admin/users/relationships

> API routes for user management

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.users` |
| Body validated by | `CreateUserSchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/users/relationships/route.ts` |

