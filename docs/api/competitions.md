# API: competitions

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/competitions/player-career

> GET /api/competitions/player-career?memberId=...&owningAssociationId=...
> Public cross-season stats for one member within an association (E6 follow-up).

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `memberId`, `owningAssociationId` |
| Source | `app/api/competitions/player-career/route.ts` |

## `GET` /api/competitions/player-stats

> GET /api/competitions/player-stats?seasonCompetitionId=...&memberId=...&limit=25
> Public player stats for a season (E6), same visibility as standings/fixtures.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `seasonCompetitionId`, `memberId`, `limit` |
| Source | `app/api/competitions/player-stats/route.ts` |

