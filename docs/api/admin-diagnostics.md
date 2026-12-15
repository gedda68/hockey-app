# API: admin / diagnostics

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/diagnostics/players-shape

> Diagnostic: shows how separate "player" records are stored, WITHOUT returning any personal data.
> Returns collection names, counts, the field names seen, and how many records already link to a member.
> Settings admins only.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Source | `app/api/admin/diagnostics/players-shape/route.ts` |

