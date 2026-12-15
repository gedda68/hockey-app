# API: export

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/export/members

> GET /api/export/members
>
> Returns all members as a flat JSON array suitable for CSV/PDF export.
> Accepts the same filter params as /api/admin/members but removes pagination.
>
> Query params: clubId?, associationId?, status?, membershipType?, search?

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `clubId`, `associationId`, `status`, `membershipType`, `search` |
| Source | `app/api/export/members/route.ts` |

## `GET` /api/export/role-requests

> GET /api/export/role-requests
>
> Returns all role requests as a flat JSON array for CSV/PDF export.
> Admin-scoped: same visibility rules as /api/admin/role-requests.
>
> Query params: status?, search?

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `status`, `search` |
| Source | `app/api/export/role-requests/route.ts` |

