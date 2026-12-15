# API: admin / award / programs

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/award-programs

> GET  /api/admin/award-programs?clubId=   → the club's season award programs
> POST /api/admin/award-programs           { seasonYear, title?, categories?, opensAt?, closesAt? }  (starts as a draft)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings POST` |
| Query parameters | `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/award-programs/route.ts` |

## `GET | PATCH` /api/admin/award-programs/{id}

> GET   /api/admin/award-programs/[id]   → the program with every nominee, how often they were nominated, and why
> PATCH /api/admin/award-programs/[id]   { action: "update", title?, categories?, opensAt?, closesAt? }
>                                        | { action: "open" | "judging" | "reopen" }
>                                        | { action: "winners", categoryId, memberIds }
>                                        | { action: "announce" }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/award-programs/[id]/route.ts` |

