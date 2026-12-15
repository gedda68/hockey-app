# API: admin / players

8 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/players

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view`, `member.create` |
| Access-matrix area | `members POST` |
| Scope check | club must be within the caller's reach |
| Query parameters | `clubId`, `status`, `gender`, `search`, `role`, `page`, `limit` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/players/route.ts` |

## `GET | PUT | PATCH | DELETE` /api/admin/players/{playerId}

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view`, `member.edit`, `member.delete` |
| Access-matrix area | `members PUT`, `members PATCH`, `members DELETE` |
| Path parameters | `playerId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/players/[playerId]/route.ts` |

## `GET | PUT` /api/admin/players/{playerId}/consent

> API for player consent & permissions data - FULL DATABASE INTEGRATION

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view`, `member.edit` |
| Access-matrix area | `members PUT` |
| Path parameters | `playerId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/players/[playerId]/consent/route.ts` |

## `GET | POST | PUT | DELETE` /api/admin/players/{playerId}/notes

> Player notes — stored on the members collection.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view`, `member.edit` |
| Access-matrix area | `members POST`, `members PUT`, `members DELETE` |
| Path parameters | `playerId` |
| Query parameters | `noteId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/players/[playerId]/notes/route.ts` |

## `GET | PUT` /api/admin/players/{playerId}/status

> API for player status data - FULL DATABASE INTEGRATION

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view`, `member.edit` |
| Access-matrix area | `members PUT` |
| Path parameters | `playerId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/players/[playerId]/status/route.ts` |

## `POST` /api/admin/players/check-duplicate

> Case-insensitive match on firstName + lastName + dateOfBirth in the members
> collection. Optionally scoped to a single club via the clubId body field.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.create` |
| Access-matrix area | `members POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/players/check-duplicate/route.ts` |

## `GET | POST` /api/admin/players/fix-duplicates

> Quick fix for duplicate playerIds
> Just visit: http://localhost:3000/api/admin/players/fix-duplicates

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.manage` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/players/fix-duplicates/route.ts` |

## `GET` /api/admin/players/next-registration-number

> Returns the next available registration number for a club's members.
> Scans the members collection for the highest numeric suffix in memberId
> or registrationNumber fields, then returns (max + 1) padded to 10 digits.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.create` |
| Query parameters | `clubId` |
| Source | `app/api/admin/players/next-registration-number/route.ts` |

