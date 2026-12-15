# API: admin / competition / votes

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/competition-votes

> GET  /api/admin/competition-votes                              → season competitions I run
> GET  /api/admin/competition-votes?seasonCompetitionId=         → the competition's vote leaderboard (team votes + umpires' and officials' votes) and settings
> POST /api/admin/competition-votes { seasonCompetitionId, action: "record", memberId }   → record the player of the season on the official awards list
>                                   { seasonCompetitionId, action: "decide", roundId, winnerId }   → choose the player of the match when the officials tied
>                                   { seasonCompetitionId, action: "settings", officials: { enabled?, closeDays? } }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions POST` |
| Scope check | association must be within the caller's reach |
| Query parameters | `seasonCompetitionId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/competition-votes/route.ts` |

