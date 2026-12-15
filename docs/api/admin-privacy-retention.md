# API: admin / privacy / retention

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/privacy-retention

> /api/admin/privacy-retention
>   GET   members whose membership ended more than 7 years ago and who have not been de-identified
>   POST  { memberIds } start an erasure request for each (they then go through the normal plan and second-administrator approval)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/privacy-retention/route.ts` |

