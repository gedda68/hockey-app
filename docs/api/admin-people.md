# API: admin / people

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/people/{kind}

> GET /api/admin/people/{umpires|technical-officials|coaches}?clubId=|associationId=
> Active people of that kind in the caller's scope (inactive are never listed). Umpires and technical officials
> include their next appointments. Super admins see everyone unless they pass a club or association.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view` |
| Path parameters | `kind` |
| Query parameters | `clubId`, `associationId` |
| Source | `app/api/admin/people/[kind]/route.ts` |

