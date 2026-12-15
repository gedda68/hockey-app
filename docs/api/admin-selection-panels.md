# API: admin / selection / panels

4 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/selection-panels/{windowId}

> GET /api/admin/selection-panels/[windowId]  panel + nominees with this person's own scores, conflicts, exemptions, eligibility
> PUT /api/admin/selection-panels/[windowId]  { members: [{memberId, role}], quorum }   organisation administrators only
>
> Until the squad is finalised a panel member sees only their own scores (so scores aren't anchored by each other);
> the chair and administrators see all.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `teams PUT` |
| Path parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-panels/[windowId]/route.ts` |

## `POST` /api/admin/selection-panels/{windowId}/scores

> POST /api/admin/selection-panels/[windowId]/scores
>   { nominationId, score: 1-10, comment? }   score a nominee (panel members only, window closed)
>   { nominationId, declareConflict: true, comment? }   say you can't judge this nominee
> A panel member with a conflict (own child, relative, household, club-mate) can't score that nominee.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `teams POST` |
| Path parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-panels/[windowId]/scores/route.ts` |

## `PATCH` /api/admin/selection-panels/{windowId}/settings

> PATCH /api/admin/selection-panels/[windowId]/settings  { appealsEnabled?: boolean, feedbackEnabled?: boolean }
> Only the chair of the selection panel switches appeals and player feedback on or off for this squad.
> Appeals already lodged are still decided when appeals are switched off; the switch only stops new ones.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PATCH` |
| Path parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-panels/[windowId]/settings/route.ts` |

## `POST` /api/admin/selection-panels/{windowId}/squad

> POST /api/admin/selection-panels/[windowId]/squad  { squad: [{ nominationId, order, isShadow?, isReserve? }] }
> The chair finalises the squad (window closed -> finalised). Every pick must be accepted, still eligible today,
> scored by a quorum of non-conflicted panel members, and free of a conflict with the chair.
> Ratifying and publishing stay on the window route and are done by someone other than the chair.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `teams POST` |
| Path parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-panels/[windowId]/squad/route.ts` |

