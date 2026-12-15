# API: calendar

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/calendar/league

> GET /api/calendar/league?seasonCompetitionId=...
> J2 — Public iCal feed for published league fixtures (same visibility rules as GET /api/fixtures).

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `seasonCompetitionId` |
| Source | `app/api/calendar/league/route.ts` |

