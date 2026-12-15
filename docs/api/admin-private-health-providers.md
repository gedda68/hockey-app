# API: admin / private / health / providers

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | PUT | DELETE` /api/admin/private-health-providers

> The private health providers now live in the one list store (Configuration → Lists). This older endpoint only reads them, in its
> old shape, for the screens that still call it; add, change and remove happen in Configuration → Lists.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Query parameters | `clubId`, `activeOnly` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/private-health-providers/route.ts` |

