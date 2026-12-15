# API: admin / deleted / records

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/deleted-records

> GET /api/admin/deleted-records?collection=&limit=
> Lists records removed through archiveDelete (newest first), so a deletion can be traced and undone.
> Platform administrators only.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.manage` |
| Query parameters | `limit`, `collection`, `restored` |
| Source | `app/api/admin/deleted-records/route.ts` |

## `POST` /api/admin/deleted-records/{deletedId}/restore

> POST /api/admin/deleted-records/[deletedId]/restore
> Puts a record removed through archiveDelete back where it came from. Platform administrators only.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.manage` |
| Path parameters | `deletedId` |
| Audit log | No |
| Source | `app/api/admin/deleted-records/[deletedId]/restore/route.ts` |

