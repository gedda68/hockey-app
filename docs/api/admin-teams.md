# API: admin / teams

11 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `PATCH` /api/admin/teams/by-id/{teamId}/lineage

> PATCH /api/admin/teams/by-id/[teamId]/lineage
> Set canonicalTeamId and/or append promotionHistory (A6).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams PATCH` |
| Scope check | club must be within the caller's reach |
| Path parameters | `teamId` |
| Body validated by | `PatchSchema` |
| Audit log | No |
| Source | `app/api/admin/teams/by-id/[teamId]/lineage/route.ts` |

## `GET` /api/admin/teams/effective-selection-policy

> GET — merged team selection policy for a club (national → … → parent association → club).
> Use from roster move / fixture validation so behaviour matches admin-configured policy.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster` |
| Access-matrix area | `teams GET` |
| Scope check | club must be within the caller's reach |
| Query parameters | `clubId` |
| Source | `app/api/admin/teams/effective-selection-policy/route.ts` |

## `GET` /api/admin/teams/players/eligible

> Fetch eligible players for a club from the members collection.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster` |
| Access-matrix area | `teams GET` |
| Scope check | club must be within the caller's reach |
| Query parameters | `clubId`, `division`, `season`, `category` |
| Source | `app/api/admin/teams/players/eligible/route.ts` |

## `GET | POST` /api/admin/teams/rosters

> GET  — list rosters (filtered by season / clubId)
> POST — create a new roster

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster`, `team.edit` |
| Access-matrix area | `teams GET`, `teams POST` |
| Scope check | club must be within the caller's reach |
| Query parameters | `season`, `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/teams/rosters/route.ts` |

## `GET | PUT` /api/admin/teams/rosters/{rosterId}

> Update roster WITH MOVE HISTORY - FIXED for Next.js 15

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit`, `team.roster` |
| Access-matrix area | `teams PUT`, `teams GET` |
| Scope check | club must be within the caller's reach |
| Path parameters | `rosterId` |
| Query parameters | `includeHistory` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/teams/rosters/[rosterId]/route.ts` |

## `GET` /api/admin/teams/rosters/{rosterId}/staff-compliance

> GET .../rosters/[rosterId]/staff-compliance — Epic G2 WWCC / credential overview.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams GET` |
| Scope check | club must be within the caller's reach |
| Path parameters | `rosterId` |
| Body validated by | `QuerySchema` |
| Source | `app/api/admin/teams/rosters/[rosterId]/staff-compliance/route.ts` |

## `POST` /api/admin/teams/rosters/{rosterId}/teams

> POST — append a new team row to a roster (was missing; duplicate PUT lived here by mistake).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `rosterId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/teams/rosters/[rosterId]/teams/route.ts` |

## `POST` /api/admin/teams/rosters/{rosterId}/teams/{teamIndex}/players

> Add player to a team roster + record selection history on the member.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `rosterId`, `teamIndex` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/teams/rosters/[rosterId]/teams/[teamIndex]/players/route.ts` |

## `PATCH | DELETE` /api/admin/teams/rosters/{rosterId}/teams/{teamIndex}/players/{playerId}

> FIXED: Support leadership object with multiple captains

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams PATCH`, `teams DELETE` |
| Scope check | club must be within the caller's reach |
| Path parameters | `rosterId`, `teamIndex`, `playerId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/teams/rosters/[rosterId]/teams/[teamIndex]/players/[playerId]/route.ts` |

## `POST` /api/admin/teams/rosters/{rosterId}/teams/{teamIndex}/staff

> POST .../staff — add staff (Epic G: validated body, WWCC + public-contact flags).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `rosterId`, `teamIndex` |
| Body validated by | `PostTeamStaffBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/teams/rosters/[rosterId]/teams/[teamIndex]/staff/route.ts` |

## `PATCH | DELETE` /api/admin/teams/rosters/{rosterId}/teams/{teamIndex}/staff/{staffId}

> PATCH/DELETE .../staff/[staffId] — Epic G validated PATCH fields.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.edit` |
| Access-matrix area | `teams PATCH`, `teams DELETE` |
| Scope check | club must be within the caller's reach |
| Path parameters | `rosterId`, `teamIndex`, `staffId` |
| Body validated by | `PatchTeamStaffBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/teams/rosters/[rosterId]/teams/[teamIndex]/staff/[staffId]/route.ts` |

