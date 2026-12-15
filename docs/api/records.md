# API: records

6 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/records/incidents

> Incident reports for a club. Anyone in the club can report one; the people who run the club see them all.
>   GET  ?status=   → reports (people at "own" level see only the ones they reported)
>   POST { occurredAt, category, description, location?, severity?, peopleInvolved?, actionTaken?, confidential? }
> Collection: club_incidents. Conduct and child-safety reports are always confidential.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Query parameters | `status` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/records/incidents/route.ts` |

## `PATCH` /api/records/incidents/{id}

> PATCH /api/records/incidents/{id}  { status?, note? }  (edit level)
> Closing or escalating a report needs admin level. Every change is added to the report's timeline.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/records/incidents/[id]/route.ts` |

## `GET | POST` /api/records/injuries

> Injuries for a club's members.
>   GET  ?status=&memberId=   → injuries (people at "own" level see only their own and their children's)
>   GET  ?people=<text>       → club members matching a name, for the add form (edit level)
>   POST { memberId, occurredAt, bodyPart, description?, severity?, teamId?, expectedReturn? }  (edit level)
> Collection: member_injuries.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `injuries POST` |
| Query parameters | `people`, `status`, `memberId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/records/injuries/route.ts` |

## `PATCH | DELETE` /api/records/injuries/{id}

> PATCH  /api/records/injuries/{id}  { status?, expectedReturn?, note? }  (edit level) - adds to the injury's history
> DELETE /api/records/injuries/{id}                                        (admin level)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `injuries PATCH`, `injuries DELETE` |
| Path parameters | `id` |
| Audit log | No |
| Source | `app/api/records/injuries/[id]/route.ts` |

## `GET | POST` /api/records/training

> Training sessions for a club.
>   GET  ?from=&to=&teamId=   → sessions (people at "own" level see only sessions they're marked in, with only their own row)
>   GET  ?teams=1             → the club's teams, to pick from (edit level)
>   GET  ?roster=<teamId>     → who is on that team, for taking attendance (edit level)
>   POST { title, startAt, endAt?, teamId?, location?, focus? }  → schedule one (edit level)
> Collection: training_sessions.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `training POST` |
| Query parameters | `teams`, `roster`, `teamId`, `from`, `to` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/records/training/route.ts` |

## `PATCH | DELETE` /api/records/training/{id}

> PATCH  /api/records/training/{id}   { title?, startAt?, endAt?, location?, focus?, status?, attendance? }  (edit level)
> DELETE /api/records/training/{id}                                                                        (admin level)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `training PATCH`, `training DELETE` |
| Path parameters | `id` |
| Audit log | No |
| Source | `app/api/records/training/[id]/route.ts` |

