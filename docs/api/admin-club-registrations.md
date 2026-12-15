# API: admin / club / registrations

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/club-registrations

> Club registrations list (club-registrations collection) with member names.
> Club users see their own club; super-admin may see all clubs or pick one with ?clubId=.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members GET` |
| Scope check | club must be within the caller's reach |
| Query parameters | `clubId`, `season`, `status`, `q`, `page` |
| Source | `app/api/admin/club-registrations/route.ts` |

