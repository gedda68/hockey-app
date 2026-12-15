# API: admin / home / gallery

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | DELETE` /api/admin/home-gallery

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms DELETE` |
| Query parameters | `scope` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/home-gallery/route.ts` |

## `GET | PUT` /api/admin/home-gallery/tiles

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PUT` |
| Query parameters | `scope` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/home-gallery/tiles/route.ts` |

