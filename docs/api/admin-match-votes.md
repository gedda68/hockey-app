# API: admin / match / votes

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/match-votes

> GET  /api/admin/match-votes   → player-of-the-match votes for the teams I coach, manage or run, with progress and results
> POST /api/admin/match-votes   { roundId, action: "close" } | { roundId, action: "decide", winnerId }   (settles a tie)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/match-votes/route.ts` |

