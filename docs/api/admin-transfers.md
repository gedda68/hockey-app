# API: admin / transfers

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/transfers

> /api/admin/transfers
>   GET   transfers I am part of: my own and my children's, or any involving a club or association I look after
>   POST  { memberId?, toClubId, reason? }  ask to move a player to another club

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members POST` |
| Query parameters | `view`, `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/transfers/route.ts` |

## `PATCH` /api/admin/transfers/{id}

> PATCH /api/admin/transfers/[id]  { action, note?, ground? }
>   accept | decline (new club) · release | refuse_release (old club) · override_release | deem_release | clear | refuse_clearance (association) · withdraw (player)
> The last approval moves the player to the new club and records the move in their history.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/transfers/[id]/route.ts` |

