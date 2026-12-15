# API: admin / scorer

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/scorer/fixtures

> GET /api/admin/scorer/fixtures?from=<ISO>&to=<ISO>
> The matches a scorer can open on their phone: fixtures that start between two moments (the app sends the
> start and end of the person's own day), limited to the associations and appointed matches the person may score.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `results.manage` |
| Scope check | association must be within the caller's reach |
| Query parameters | `from`, `to` |
| Source | `app/api/admin/scorer/fixtures/route.ts` |

