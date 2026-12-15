# API: admin / config

7 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | PUT | DELETE` /api/admin/config

> API endpoint to fetch configuration items

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Query parameters | `activeOnly`, `configType`, `_id` |
| Audit log | No |
| Source | `app/api/admin/config/route.ts` |

## `GET | POST | PUT | DELETE` /api/admin/config/{type}

> Unified API - Next.js 15 Compatible with Member Roles & Membership Types

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Path parameters | `type` |
| Query parameters | `clubId`, `activeOnly`, `id` |
| Audit log | No |
| Source | `app/api/admin/config/[type]/route.ts` |

## `GET | PUT` /api/admin/config/committee-positions

> API for managing committee positions configuration

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/config/committee-positions/route.ts` |

## `GET | PUT` /api/admin/config/fee-categories

> API for managing fee categories configuration

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/config/fee-categories/route.ts` |

## `GET | POST | PUT | DELETE` /api/admin/config/gender.old

> CRUD API for config_gender

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Query parameters | `activeOnly`, `id` |
| Audit log | No |
| Source | `app/api/admin/config/gender.old/route.ts` |

## `GET | POST | PUT | DELETE` /api/admin/config/relationships

> CRUD API for config_relationships

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Query parameters | `activeOnly`, `id` |
| Audit log | No |
| Source | `app/api/admin/config/relationships/route.ts` |

## `GET | POST | PUT | DELETE` /api/admin/config/roles

> CRUD API for member_roles (enhanced for config management)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Scope check | club must be within the caller's reach |
| Query parameters | `activeOnly`, `category`, `clubId`, `id` |
| Audit log | No |
| Source | `app/api/admin/config/roles/route.ts` |

