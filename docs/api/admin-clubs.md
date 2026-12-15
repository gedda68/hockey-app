# API: admin / clubs

19 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | PUT | DELETE` /api/admin/clubs

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.view`, `club.create`, `club.edit`, `club.delete` |
| Access-matrix area | `settings POST`, `settings PUT`, `settings DELETE` |
| Scope check | association, club must be within the caller's reach |
| Query parameters | `associationId`, `parentAssociationId`, `region`, `state`, `status`, `search`, `ids`, `page`, `limit`, `simple`, `id`, `userId`, `userName`, `mode` |
| Audit log | No |
| Source | `app/api/admin/clubs/route.ts` |

## `GET | PUT` /api/admin/clubs/{id}

> Looks up clubs by slug (preferred) or legacy id.
> Auto-generates + persists slug if the club record doesn't have one yet.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.view`, `club.edit` |
| Access-matrix area | `settings PUT` |
| Scope check | club, association must be within the caller's reach |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/route.ts` |

## `GET` /api/admin/clubs/{id}/association-options

> GET — parent-association choices for ClubForm (club-scoped users lack association.view).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.view`, `club.edit` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Source | `app/api/admin/clubs/[id]/association-options/route.ts` |

## `GET` /api/admin/clubs/{id}/dashboard

> /api/admin/clubs/[id]/dashboard
>   GET  what the club needs to look at: teams that can't field a side, squads not named, rostered players who aren't financial,
>        payment plan requests, and (for treasurers) what is overdue.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster`, `team.edit` |
| Access-matrix area | `teams GET` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Source | `app/api/admin/clubs/[id]/dashboard/route.ts` |

## `GET | POST` /api/admin/clubs/{id}/draft

> /api/admin/clubs/[id]/draft  — the club's side of its association's player draft.
>   GET   the draft, the ranked pool, the club's picks, trades, offers and contracts
>   POST  { action: "pick", pickNo, memberId } | { action: "pass", pickNo }
>         { action: "propose", toClubId, fromGives: number[], toGives: number[], note? }   offer a pick trade (no cash)
>         { action: "respond", tradeId, decision: "accept"|"reject"|"cancel" }              the other club answers, or the proposer withdraws
>         { action: "offer", entryId, decision: "accept"|"pass" }                           a late arrival offered to this club
>         { action: "release", contractId, reason? }                                         let a contracted player go

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams GET`, `teams POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/draft/route.ts` |

## `GET | PUT` /api/admin/clubs/{id}/fees

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.fees` |
| Access-matrix area | `fees GET`, `fees PUT` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/fees/route.ts` |

## `GET | POST | DELETE` /api/admin/clubs/{id}/invites

> POST /api/admin/clubs/[id]/invites
>   Registrar generates a tokenised invite link for a club.
>   Optionally sends an invite email to a specific recipient.
>
> GET /api/admin/clubs/[id]/invites
>   Lists all non-revoked invite tokens for the club (most-recent first).
>
> DELETE /api/admin/clubs/[id]/invites?tokenId=invite-xxx
>   Revokes a specific invite token.
>
> Required permission: registration.manage
> Scope: caller must have access to the specified club.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.manage` |
| Access-matrix area | `members POST`, `members GET`, `members DELETE` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Query parameters | `tokenId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/invites/route.ts` |

## `GET` /api/admin/clubs/{id}/match-rosters

> GET /api/admin/clubs/[id]/match-rosters
> A club's own upcoming/recent matches (all its teams) with the roster edit
> window for each, plus the club's eligible players. Clubs only ever see their
> own teams — never another club's.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster`, `team.edit` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Source | `app/api/admin/clubs/[id]/match-rosters/route.ts` |

## `GET` /api/admin/clubs/{id}/members

> Looks up club by slug or legacy id, then returns its members.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.members` |
| Access-matrix area | `members GET` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Source | `app/api/admin/clubs/[id]/members/route.ts` |

## `GET | PUT | DELETE` /api/admin/clubs/{id}/option-lists

> /api/admin/clubs/{clubId}/option-lists
>   GET                 every drop-down list as this club sees it
>   PUT    ?key=        save the club's own version of one list  { items: [{ id?, name, isActive }] }
>   DELETE ?key=        go back to the platform list

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings PUT`, `settings DELETE` |
| Path parameters | `id` |
| Query parameters | `key` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/option-lists/route.ts` |

## `GET` /api/admin/clubs/{id}/partner-click-stats

> GET — O4 aggregated partner strip clicks for a club.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Query parameters | `from`, `to` |
| Source | `app/api/admin/clubs/[id]/partner-click-stats/route.ts` |

## `GET | POST` /api/admin/clubs/{id}/role-matrix

> /api/admin/clubs/{clubOrAssociationId}/role-matrix
>   GET    the organisation's roles with the access code for every area (standard list + its own changes)
>   POST   one change: { action: "setAccess" | "retire" | "restore" | "reset" | "remove", roleKey, access? }
>                      or { action: "add", name, category?, level?, scope?, blueCardRequired?, copyFrom? }
> Changing who can do what needs Admin on Users & Roles, so only the people who assign roles can change the matrix.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/role-matrix/route.ts` |

## `GET` /api/admin/clubs/{id}/roster-division-options

> GET — slots published by the club's governing association for a season + existing roster triples for this club.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Query parameters | `season` |
| Source | `app/api/admin/clubs/[id]/roster-division-options/route.ts` |

## `GET | PUT` /api/admin/clubs/{id}/selection-policy

> GET/PUT — club-level team selection policy (overrides parent association chain).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.view`, `club.edit`, `association.edit` |
| Access-matrix area | `settings PUT` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/selection-policy/route.ts` |

## `PATCH` /api/admin/clubs/{id}/status

> PATCH /api/admin/clubs/[id]/status  { active: boolean, reason?: string }
> Deactivate or reactivate a club. History is kept; only administrators of the club's association may do this.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings PATCH` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/status/route.ts` |

## `GET` /api/admin/clubs/{id}/support

> GET /api/admin/clubs/[id]/support
> A read-only picture of one club for the people helping it: setup checklist, administrators, what's overdue, recent changes.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.view` |
| Access-matrix area | `settings GET` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Source | `app/api/admin/clubs/[id]/support/route.ts` |

## `GET | POST` /api/admin/clubs/{id}/team-outlook

> /api/admin/clubs/[id]/team-outlook
>   GET   the club's matches in the next 14 days: who is away, can each team field a side, is the squad named
>   POST  { fixtureId, teamId }  ask the squad "can you play?" (or nudge those who haven't answered); players and a child's guardians

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster`, `team.edit` |
| Access-matrix area | `teams GET`, `teams POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/clubs/[id]/team-outlook/route.ts` |

## `GET | POST` /api/admin/clubs/{id}/volunteer-duty-roster

> GET/POST — O3 club volunteer duty roster (CRM list + manual lead).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `volunteers GET`, `volunteers POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id` |
| Body validated by | `AdminVolunteerDutyLeadCreateSchema` |
| Audit log | No |
| Source | `app/api/admin/clubs/[id]/volunteer-duty-roster/route.ts` |

## `PATCH | DELETE` /api/admin/clubs/{id}/volunteer-duty-roster/{leadId}

> PATCH/DELETE — O3 volunteer duty lead (CRM).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `volunteers PATCH`, `volunteers DELETE` |
| Scope check | club must be within the caller's reach |
| Path parameters | `id`, `leadId` |
| Body validated by | `AdminVolunteerDutyLeadPatchSchema` |
| Audit log | No |
| Source | `app/api/admin/clubs/[id]/volunteer-duty-roster/[leadId]/route.ts` |

