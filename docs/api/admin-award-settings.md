# API: admin / award / settings

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/award-settings

> GET / PUT /api/admin/award-settings?clubId=  → whether player-of-the-match votes open after each game, and for how long

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings PUT` |
| Query parameters | `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/award-settings/route.ts` |

