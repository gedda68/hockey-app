# API: admin / news

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/news

> Admin API for managing news items with image upload (tenant-scoped).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms GET`, `comms POST` |
| Scope check | association, club must be within the caller's reach |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/news/route.ts` |

## `PUT | PATCH | DELETE` /api/admin/news/{id}

> Admin API for updating/deleting news items (tenant-scoped).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PUT`, `comms PATCH`, `comms DELETE` |
| Path parameters | `id` |
| Audit log | No |
| Source | `app/api/admin/news/[id]/route.ts` |

