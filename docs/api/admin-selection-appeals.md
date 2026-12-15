# API: admin / selection / appeals

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/selection-appeals

> /api/admin/selection-appeals
>   GET  ?view=mine            my nominations I can appeal, and my appeals (a parent sees their children's)
>   GET  ?windowId=            appeals for a window (administrators of that organisation)
>   POST { nominationId, ground, statement }   lodge an appeal

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams POST` |
| Query parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-appeals/route.ts` |

## `PATCH` /api/admin/selection-appeals/{id}

> PATCH /api/admin/selection-appeals/[id]
>   { action: "decide", outcome: "upheld"|"dismissed", reason, remedy? }  someone uninvolved in the selection
>   { action: "withdraw" }                                               the person who lodged it

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-appeals/[id]/route.ts` |

