# API: admin / sponsors

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/sponsors/blocked

> GET /api/admin/sponsors/blocked?type=club|association&id=...
> Which kinds of sponsor an association above (or the association itself) keeps off its sponsor bars, so the sponsor
> editors can warn before someone adds one that will be hidden. Read-only; returns category names only.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Query parameters | `type`, `id` |
| Source | `app/api/admin/sponsors/blocked/route.ts` |

