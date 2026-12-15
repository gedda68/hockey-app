# API: admin / rosters

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/rosters

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster`, `team.edit` |
| Access-matrix area | `teams POST` |
| Query parameters | `year` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/rosters/route.ts` |

## `GET | PUT | DELETE` /api/admin/rosters/{ageGroup}

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster`, `team.edit` |
| Access-matrix area | `teams PUT`, `teams DELETE` |
| Scope check | club must be within the caller's reach |
| Path parameters | `ageGroup` |
| Query parameters | `season` |
| Audit log | No |
| Source | `app/api/admin/rosters/[ageGroup]/route.ts` |

## `POST | PUT | DELETE` /api/admin/rosters/bulk

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams POST`, `teams DELETE`, `teams PUT` |
| Audit log | No |
| Source | `app/api/admin/rosters/bulk/route.ts` |

