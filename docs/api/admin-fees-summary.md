# API: admin / fees / summary

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/fees-summary

> GET /api/admin/fees-summary[?format=csv]
> The treasurer's summary for the people and clubs the caller can see: billed, collected, owed, overdue, ageing,
> payment plans, discounts, and who owes most. ?format=csv downloads the debtors list.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `year`, `format` |
| Source | `app/api/admin/fees-summary/route.ts` |

