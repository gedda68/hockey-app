# API: admin / training

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | DELETE` /api/admin/training/outbox

> /api/admin/training/outbox  GET  the messages a training site would have sent (newest first). Not found anywhere else.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `training DELETE` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/training/outbox/route.ts` |

