# API: admin / player / pool

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/player-pool

> /api/admin/player-pool
>   GET  (no view)            offers I am part of: my own and my children's, my club's, or those of associations I look after
>   GET  ?view=associations   associations I can act for
>   GET  ?view=ageGroups&associationId=
>   GET  ?view=loaned&associationId=   players on loan to my association and their nomination state
>   GET  ?view=pools&associationId=&tier=&ageGroup=&gender=   each pool as its own list
>   GET  ?view=available&associationId=&tier=&ageGroup=&gender=   players in the pool at my level, for me to ask for
>   GET  ?view=tournaments&ageGroup=&season=
>   POST { memberId, ageGroup, tier, seasonYear? }         offer a player to the pool

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members POST` |
| Query parameters | `view`, `associationId`, `gender`, `ageGroup`, `season`, `tier` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/player-pool/route.ts` |

## `PATCH` /api/admin/player-pool/{id}

> PATCH /api/admin/player-pool/[id]  { action, note?, feeCents?, associationId?, tournamentId? }
>   approve | decline_offer (player's association) · withdraw_offer · request | withdraw_request (association at the same level)
>   recall (player's association, 7+ days before the tournament) | cancel_exceptional (injury, illness; fee refunded)
>   release | refuse_release (player's association) · accept | decline (asking association) · consent | decline_consent (player or parent)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/player-pool/[id]/route.ts` |

