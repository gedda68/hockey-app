# API: admin / competitions

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/competitions

> Competition + SeasonCompetition admin API (association-owned).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `competitions GET`, `competitions POST` |
| Query parameters | `owningAssociationId`, `season`, `include` |
| Body validated by | `CreateCompetitionRequestSchema`, `CompetitionSchema`, `CreateSeasonCompetitionRequestSchema`, `SeasonCompetitionSchema`, `FinalsSeriesConfigSchema` |
| Audit log | No |
| Source | `app/api/admin/competitions/route.ts` |

