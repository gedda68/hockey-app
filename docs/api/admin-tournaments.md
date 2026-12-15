# API: admin / tournaments

15 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/tournaments

> GET  – list tournaments (filter by season, ageGroup); D1 host scope filter
> POST – create a new tournament (auto-creates a nomination period when saved)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions POST` |
| Query parameters | `season`, `ageGroup` |
| Body validated by | `CreateRepTournamentBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/tournaments/route.ts` |

## `GET | PUT | DELETE` /api/admin/tournaments/{id}

> GET    – single tournament
> PUT    – update tournament (re-calculates nomination period end date if not custom)
> DELETE – remove tournament

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions PUT`, `competitions DELETE` |
| Path parameters | `id` |
| Query parameters | `includeEntries` |
| Body validated by | `PatchRepTournamentBodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/route.ts` |

## `GET | POST` /api/admin/tournaments/{id}/awards

> GET / POST — awards for a representative tournament.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions POST` |
| Path parameters | `id` |
| Body validated by | `CreateCompetitionAwardBodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/awards/route.ts` |

## `PATCH | DELETE` /api/admin/tournaments/{id}/awards/{awardRecordId}

> PATCH / DELETE — single tournament award.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions PATCH`, `competitions DELETE` |
| Path parameters | `id`, `awardRecordId` |
| Body validated by | `PatchCompetitionAwardBodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/awards/[awardRecordId]/route.ts` |

## `GET | PUT` /api/admin/tournaments/{id}/draw

> GET  – current tournament draw
> PUT  – merge patch into `rep_tournaments.draw` (validated entry IDs)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions PUT` |
| Path parameters | `id` |
| Body validated by | `PatchTournamentDrawStateSchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/draw/route.ts` |

## `POST` /api/admin/tournaments/{id}/draw/generate

> POST – generate pools / knockout structure from current entries (and optional seeds)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions POST` |
| Path parameters | `id` |
| Body validated by | `DrawGenerateBodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/draw/generate/route.ts` |

## `POST` /api/admin/tournaments/{id}/draw/import-seeds

> POST – set draw seeds from a season competition ladder (by team id)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions POST` |
| Path parameters | `id` |
| Body validated by | `DrawImportSeedsBodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/draw/import-seeds/route.ts` |

## `POST` /api/admin/tournaments/{id}/draw/plan

> /api/admin/tournaments/[id]/draw/plan  (format planner)
>   POST { action: "suggest", priorTournamentId? }            workable layouts for the entered teams, the seeding order and the new teams
>   POST { action: "preview", optionId, priorTournamentId? }  the seeded placement for one layout (the screen lets admins move teams)
>   POST { action: "apply", placement, priorTournamentId? }   write the pools/divisions and seeds into the draw (finals stay manual)
>   POST { action: "placings", placings: { [entryId]: place } }  record this tournament's final placings, used to seed next year
> Seeding comes from the prior tournament's recorded placings (matched by canonical team); new teams go last.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions POST` |
| Path parameters | `id` |
| Body validated by | `TournamentDrawStateSchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/draw/plan/route.ts` |

## `GET | POST` /api/admin/tournaments/{id}/fixtures

> GET  — list rep tournament fixtures (D4)
> POST — generate pool round-robin and/or knockout rows from draw (D3)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions POST` |
| Path parameters | `id` |
| Body validated by | `RepTournamentFixturesGenerateBodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/fixtures/route.ts` |

## `GET | PATCH` /api/admin/tournaments/{id}/fixtures/{fixtureId}

> GET   — single rep tournament fixture
> PATCH — schedule / publish (D4)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions PATCH` |
| Path parameters | `id`, `fixtureId` |
| Body validated by | `PatchRepTournamentFixtureBodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/fixtures/[fixtureId]/route.ts` |

## `PATCH` /api/admin/tournaments/{id}/fixtures/{fixtureId}/result

> PATCH — rep tournament fixture result (D4; mirrors league result shape, auto-approve for host).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions PATCH` |
| Path parameters | `id`, `fixtureId` |
| Body validated by | `BodySchema` |
| Audit log | No |
| Source | `app/api/admin/tournaments/[id]/fixtures/[fixtureId]/result/route.ts` |

## `GET | PATCH` /api/admin/tournaments/{id}/fixtures/{fixtureId}/scorer

> Live scoring for a rep tournament game.
> GET   the screen's context: both squads, who has played, the events so far, and the game's rules (bonus goal, shootout if drawn).
> PATCH { shootoutIfDrawn } switch the shootout on or off for this game (a drawn game goes to the shootout rules when it is on).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions PATCH` |
| Path parameters | `id`, `fixtureId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/tournaments/[id]/fixtures/[fixtureId]/scorer/route.ts` |

## `POST | DELETE` /api/admin/tournaments/{id}/fixtures/{fixtureId}/scorer/event

> POST   add ONE event to a rep game (safe to send twice)   DELETE   take ONE event off again (undo)
> Used by the live scoring screen, so two scorers or a phone that reconnects can never wipe each other's events.
> Everyone who has an event is marked as having played, so their games and goals count towards their record.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions POST`, `competitions DELETE` |
| Path parameters | `id`, `fixtureId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/tournaments/[id]/fixtures/[fixtureId]/scorer/event/route.ts` |

## `GET | PUT` /api/admin/tournaments/{id}/fixtures/{fixtureId}/sheet

> GET — the match sheet for one rep tournament fixture: both squads (names) and who played, with goals, assists, saves and cards.
> PUT — save the sheet. Everyone named must be in that team's tournament squad.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions PUT` |
| Path parameters | `id`, `fixtureId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/tournaments/[id]/fixtures/[fixtureId]/sheet/route.ts` |

## `GET` /api/admin/tournaments/{id}/nominations

> GET /api/admin/tournaments/[id]/nominations — which participating associations have nominated their teams, and which teams still need players.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `competitions GET` |
| Path parameters | `id` |
| Source | `app/api/admin/tournaments/[id]/nominations/route.ts` |

