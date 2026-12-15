# API: admin / surveys

7 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/surveys

> Surveys for members, run by teams, clubs, associations or the national body.
>   GET  → the surveys this person may manage, with how many people were asked and have answered
>   POST → a new survey, saved as a draft (publish it from its own page)
> Who may run one: same as announcements (Communications at edit level, or login role).
> Collections: surveys, survey_invites, survey_responses.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/surveys/route.ts` |

## `GET | PUT | DELETE` /api/admin/surveys/{id}

> GET    /api/admin/surveys/{id}   the survey with its progress
> PUT    /api/admin/surveys/{id}   edit it. A draft can change anything; once published only the wording around the
>                                  questions, the closing date and the reminder can change (answers must stay comparable).
> DELETE /api/admin/surveys/{id}   remove a draft (published surveys are closed instead)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PUT`, `comms DELETE` |
| Path parameters | `id` |
| Audit log | No |
| Source | `app/api/admin/surveys/[id]/route.ts` |

## `POST` /api/admin/surveys/{id}/close

> POST /api/admin/surveys/{id}/close — stop taking answers now.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/surveys/[id]/close/route.ts` |

## `POST` /api/admin/surveys/{id}/publish

> POST /api/admin/surveys/{id}/publish
> Works out who the survey goes to, gives each person their private link, and opens it (now, or at its opening time).
> Emails go out straight away when it opens now, otherwise when it opens (hourly job).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/surveys/[id]/publish/route.ts` |

## `GET` /api/admin/surveys/{id}/results

> GET /api/admin/surveys/{id}/results            counts, averages and written answers
> GET /api/admin/surveys/{id}/results?format=csv  one row per response (no names on an anonymous survey)
> An anonymous survey shows nothing but the response count until enough people have answered.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Query parameters | `format` |
| Source | `app/api/admin/surveys/[id]/results/route.ts` |

## `GET` /api/admin/surveys/options

> GET /api/admin/surveys/options
> The choices the survey builder offers this person: where they can run a survey (their association, club, teams;
> everything for a super-admin) and the competitions and tournaments a survey can be about.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/admin/surveys/options/route.ts` |

## `POST` /api/admin/surveys/preview

> POST /api/admin/surveys/preview  { level, scopeId?, includeBelow?, audience? }
> How many people a survey would go to, and how many of them can be emailed. Same permissions as running it.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/surveys/preview/route.ts` |

