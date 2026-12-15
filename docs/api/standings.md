# API: standings

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/standings

> GET /api/standings?seasonCompetitionId=...&includeRollups=1
> Public standings derived from approved fixture results (E4, E5, E8).

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `seasonCompetitionId`, `includeRollups` |
| Source | `app/api/standings/route.ts` |

