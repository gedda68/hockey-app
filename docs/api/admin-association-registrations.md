# API: admin / association / registrations

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/association-registrations

> Association registrations list (association-registrations collection) with member names.
> Association users see their own association; super-admin may see all or pick one with ?associationId=.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members GET` |
| Scope check | association must be within the caller's reach |
| Query parameters | `associationId`, `season`, `status`, `q`, `page` |
| Source | `app/api/admin/association-registrations/route.ts` |

## `GET` /api/admin/association-registrations/summary

> Registration totals for an association: by status and by club, for one season.
> Association users see their own association; a platform administrator picks one with ?associationId=.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members GET` |
| Scope check | association must be within the caller's reach |
| Query parameters | `associationId`, `season` |
| Source | `app/api/admin/association-registrations/summary/route.ts` |

