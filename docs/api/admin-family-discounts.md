# API: admin / family / discounts

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/family-discounts

> POST /api/admin/family-discounts { apply?: boolean }
> Works out family discounts on the club's unpaid fees. Without apply it only shows what would change.
> Applying adds a negative "Family discount" line to each affected unpaid payment, once.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/family-discounts/route.ts` |

