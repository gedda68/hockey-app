# API: admin / sponsor / report

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/sponsor-report

> GET /api/admin/sponsor-report?scopeType=club|association&scopeId=&from=&to=&format=json|csv|html&partner=
> How often each sponsor's logo was shown and clicked, against the period before, for the club (or association) the
> signed-in person runs. `format=html&partner=` is a page for one sponsor to send or print; `format=csv` opens in a spreadsheet.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Source | `app/api/admin/sponsor-report/route.ts` |

