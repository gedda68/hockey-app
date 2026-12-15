# API: admin / nomination / windows

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/nomination-windows

> GET  /api/admin/nomination-windows  — list windows (filtered by season, category, scopeId, status)
> POST /api/admin/nomination-windows  — create a new window

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `teams POST` |
| Query parameters | `seasonYear`, `category`, `scopeId`, `status` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/nomination-windows/route.ts` |

## `GET | PATCH | DELETE` /api/admin/nomination-windows/{windowId}

> GET    /api/admin/nomination-windows/[windowId]  — fetch single window
> PATCH  /api/admin/nomination-windows/[windowId]  — update window (dates, status transitions)
> DELETE /api/admin/nomination-windows/[windowId]  — delete draft window only
>
> Status transitions:
>   draft → open        (manual — admin publishes)
>   open  → closed      (manual override or auto on closeDate passing)
>   closed → balloting  (ballot workflow only — admin triggers ballot)
>   balloting → completed
>   closed → completed  (non-rep approval workflow — admin marks complete)
>   closed → finalised  (rep-team approval — selector locks squad)
>   finalised → ratified   (committee ratifies squad)
>   ratified  → published  (squad announced; congratulations emails sent)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `teams PATCH`, `teams DELETE` |
| Path parameters | `windowId` |
| Audit log | No |
| Source | `app/api/admin/nomination-windows/[windowId]/route.ts` |

