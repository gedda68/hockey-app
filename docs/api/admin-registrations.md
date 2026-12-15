# API: admin / registrations

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `PUT` /api/admin/registrations/{memberId}/fees

> PUT /api/admin/registrations/[memberId]/fees
> A club administrator can add / edit / remove fee lines for THEIR club on a member's registration;
> an association administrator for THEIR association. Every change is recorded in `feeChanges`.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members PUT` |
| Path parameters | `memberId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/registrations/[memberId]/fees/route.ts` |

