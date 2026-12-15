# API: admin / umpires

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/umpires/assign

> POST /api/admin/umpires/assign
>
> Assigns an official from the association's register to a fixture slot:
>
>  1. Validates the fixture exists and the caller has scope access.
>  2. Runs a COI + availability check (blocking unless coiOverride=true).
>  3. Upserts the umpire slot in `league_fixtures.umpires[]`.
>  4. Creates (or replaces) an `umpire_assignments` document with a fresh
>     64-char hex response token (valid 14 days).
>  5. Looks up the official's email address and fires a styled assignment
>     notification email (fire-and-forget).
>
> Request body (JSON):
>   {
>     fixtureId:           string  (required)
>     seasonCompetitionId: string  (required)
>     umpireId:            string  (required — memberId or umpireNumber)
>     umpireType:          string  (required — e.g. "Match Umpire 1")
>     slotIndex?:          number  (0-based; if omitted, slot is appended)
>     qualificationTier?:  string | null

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Body validated by | `PostUmpireAssignBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/umpires/assign/route.ts` |

## `GET` /api/admin/umpires/available

> GET /api/admin/umpires/available
>
> Returns all officials from the association's official register for a given
> fixture, categorised by whether they have blocking COI issues, warnings only,
> or are fully clear.
>
> Query parameters (all required):
>   fixtureId            — ID of the league fixture
>   seasonCompetitionId  — used to resolve the fixture and its association
>
> Response shape:
>   {
>     fixtureId, seasonCompetitionId, associationId,
>     available:    OfficialEntry[],   // no blocking issues
>     hasWarnings:  OfficialEntry[],   // warnings only (e.g. limited availability)
>     blocked:      OfficialEntry[],   // one or more blocking issues
>   }
>
> OfficialEntry:
>   { officialRecordId, displayName, memberId, umpireNumber, primaryClubId,
>     qualificationCodes, levelLabel, allocationAvailability, umpireId,
>     issues: CoiIssue[] }
>
> Requires: competitions.manage | competitions.fixtures
>           +

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Query parameters | `fixtureId`, `seasonCompetitionId`, `guests` |
| Source | `app/api/admin/umpires/available/route.ts` |

