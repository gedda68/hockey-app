# API: admin / team / entries

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | DELETE` /api/admin/team-entries

> Club side of team entries.
>   GET    → competitions open for entry to this club, the club's teams, and the club's entries with their status
>   POST   { seasonCompetitionId, teamId, divisionId, grade?, venue?, preferredTimes?, unavailableDates?, contactName,
>            contactEmail?, contactPhone?, feeAcknowledged: true }
>   DELETE ?entryId=   → take an entry back, until the association has approved it
> Club admin and committee only; the association decides each entry.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams GET`, `teams POST`, `teams DELETE` |
| Scope check | club must be within the caller's reach |
| Query parameters | `entryId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/team-entries/route.ts` |

