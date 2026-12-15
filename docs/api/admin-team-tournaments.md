# API: admin / team / tournaments

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/team-tournaments

> GET  /api/admin/team-tournaments
>   List team tournament entries. Filterable by season, clubId, tournamentId.
>
> POST /api/admin/team-tournaments
>   Create a new team tournament entry.
>   Looks up team and tournament to denormalise names.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.payments` |
| Access-matrix area | `teams POST` |
| Query parameters | `season`, `clubId`, `tournamentId`, `teamId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/team-tournaments/route.ts` |

## `GET | PUT | DELETE` /api/admin/team-tournaments/{entryId}

> GET    /api/admin/team-tournaments/[entryId]   — full entry with fee items
> PUT    /api/admin/team-tournaments/[entryId]   — update fee items, roster, status
> DELETE /api/admin/team-tournaments/[entryId]   — delete (draft/withdrawn only)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.payments` |
| Access-matrix area | `teams PUT`, `teams DELETE` |
| Scope check | club must be within the caller's reach |
| Path parameters | `entryId` |
| Audit log | No |
| Source | `app/api/admin/team-tournaments/[entryId]/route.ts` |

## `POST` /api/admin/team-tournaments/{entryId}/distribute

> POST /api/admin/team-tournaments/[entryId]/distribute
>
> Calculates each attending member's share of every fee item and
> upserts a MemberTournamentFee document per member.
>
> Split logic:
>   - "equal"  → totalAmountCents / attendingCount (remainder allocated to first member)
>   - "manual" → uses overrides[memberId][itemId] from request body;
>                falls back to equal split if no override provided
>
> Existing paid/waived items are preserved — only "outstanding" items are
> recalculated, so running distribute again after partial payment is safe.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.payments` |
| Access-matrix area | `teams POST` |
| Path parameters | `entryId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/team-tournaments/[entryId]/distribute/route.ts` |

