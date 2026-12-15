# API: admin / result / disputes

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/result-disputes

> /api/admin/result-disputes
>   GET   disputes you raised (club) or may decide (association), and the recent matches your club could still dispute
>   POST  { seasonCompetitionId, fixtureId, reason }  dispute a result (club officials, within 7 days of the result)

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/result-disputes/route.ts` |

## `PATCH` /api/admin/result-disputes/{id}

> PATCH /api/admin/result-disputes/[id]
>   { action: "request_info" | "reply" | "uphold" | "dismiss" | "withdraw", text?, correctedTo?: { homeScore, awayScore } }

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/result-disputes/[id]/route.ts` |

