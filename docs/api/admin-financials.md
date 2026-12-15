# API: admin / financials

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/financials/registration-summary

> GET /api/admin/financials/registration-summary
> Epic H3: aggregate registration payments by club / association line items, GST component, CSV export.
>
> Query: seasonYear?, status?, clubId?, format=json|csv

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `reports.financial`, `registration.payments`, `registration.manage`, `registration.approve` |
| Query parameters | `seasonYear`, `status`, `clubId`, `format` |
| Source | `app/api/admin/financials/registration-summary/route.ts` |

