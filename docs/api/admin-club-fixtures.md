# API: admin / club / fixtures

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/club-fixtures

> GET /api/admin/club-fixtures[?clubId=]
> A club's upcoming fixtures (next 60 days), results (last 30 days) and the published ladders of the competitions its
> teams are in, for all its teams, read-only.
> Club staff see their own club; anyone else needs access to the club they ask for.

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `clubId` |
| Source | `app/api/admin/club-fixtures/route.ts` |

