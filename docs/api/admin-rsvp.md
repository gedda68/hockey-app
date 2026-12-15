# API: admin / rsvp

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/rsvp

> GET  /api/admin/rsvp   → the requests for teams I can manage, with how many have answered
> POST /api/admin/rsvp   → ask a team "can you play on <date>?" { teamId, title, matchDate, startsAt?, venue?, fixtureId?, note?, squadSize? }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/rsvp/route.ts` |

## `GET | POST | DELETE` /api/admin/rsvp/{id}

> GET    /api/admin/rsvp/<id>   → who is in, maybe, out, away and hasn't answered
> POST   { action: "remind" | "sync" | "close" | "reopen" }
> DELETE                          → remove the request and its answers

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams POST`, `teams DELETE` |
| Path parameters | `id` |
| Audit log | No |
| Source | `app/api/admin/rsvp/[id]/route.ts` |

## `GET` /api/admin/rsvp/options

> GET /api/admin/rsvp/options: the teams this person can ask, with each team's upcoming fixtures to pick from.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/admin/rsvp/options/route.ts` |

