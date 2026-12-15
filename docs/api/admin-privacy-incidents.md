# API: admin / privacy / incidents

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/privacy-incidents

> /api/admin/privacy-incidents — the data breach register.
>   GET   incidents you may see, each with its deadlines and clocks
>   POST  report a suspected or actual breach (any club or association administrator or registrar)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/privacy-incidents/route.ts` |

## `PATCH` /api/admin/privacy-incidents/{id}

> PATCH /api/admin/privacy-incidents/[id] — one step: contain | assess | review | record_regulator | record_individuals | close

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/privacy-incidents/[id]/route.ts` |

