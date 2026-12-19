# API: admin / system / health

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/system-health

> GET /api/admin/system-health — is the live site set up properly? Super administrators only.
> Returns the database check and what is and isn't configured. It says whether each setting is present, never its value.

| | |
|---|---|
| Access | Cron secret (CRON_SECRET); Signed-in staff with the permission or area below |
| Permissions | `system.settings` |
| Source | `app/api/admin/system-health/route.ts` |

