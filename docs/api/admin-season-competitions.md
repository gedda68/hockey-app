# API: admin / season / competitions

28 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PATCH` /api/admin/season-competitions/{seasonCompetitionId}

> Manage a SeasonCompetition lifecycle + configuration (divisions/eligibility source-of-truth).
> PATCH body can carry seasonFormat { legs: 1-4 or null (automatic), finals: none, placings (2/4/6/8 places), a series template, or null (automatic) }: how many times teams meet and what follows the regular season.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET`, `fixtures PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Body validated by | `UpdateSeasonCompetitionSchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/route.ts` |

## `GET | POST` /api/admin/season-competitions/{seasonCompetitionId}/awards

> GET / POST — list or create awards for a season competition (league).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `results.manage` |
| Access-matrix area | `fixtures GET`, `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Body validated by | `CreateCompetitionAwardBodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/awards/route.ts` |

## `PATCH | DELETE` /api/admin/season-competitions/{seasonCompetitionId}/awards/{awardRecordId}

> PATCH / DELETE — single award row for a league season competition.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `results.manage` |
| Access-matrix area | `fixtures PATCH`, `fixtures DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `awardRecordId` |
| Body validated by | `PatchCompetitionAwardBodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/awards/[awardRecordId]/route.ts` |

## `GET` /api/admin/season-competitions/{seasonCompetitionId}/draw/check

> GET /api/admin/season-competitions/[id]/draw/check
> Clashes in the fixtures already saved: pitches, teams, umpires, travel and own-club umpiring.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/draw/check/route.ts` |

## `GET | POST` /api/admin/season-competitions/{seasonCompetitionId}/finals

> /api/admin/season-competitions/[seasonCompetitionId]/finals
>   GET   the finals games, what would fill the next ones, and whether the regular season is finished
>   POST  { action: "create", grandFinalDate, startTime?, endTime?, matchMinutes?, pitchIds? }  create every finals game with placeholder teams
>         { action: "rules", tiebreak: "ladder"|"shootout", discipline: "field"|"indoor" } change how drawn games are settled (games not yet played)
>         { action: "confirm", fixtureIds?: string[] }                                         apply the proposed fills (all, or just those games)
>         { action: "remove" }                                                                   delete the finals games, if none has been played
> Fills are always recomputed on the server from the ladder and results; the client only says which to confirm.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET`, `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/finals/route.ts` |

## `GET` /api/admin/season-competitions/{seasonCompetitionId}/fixtures

> GET /api/admin/season-competitions/[seasonCompetitionId]/fixtures
> List all fixtures for a season competition (admin).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/route.ts` |

## `PATCH` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}

> PATCH /api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]
> Update venue, schedule, publish state (E2).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Body validated by | `PatchLeagueFixtureBodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/route.ts` |

## `PATCH` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/attendance

> PATCH .../fixtures/[fixtureId]/attendance   { umpireId, umpireType?, attendance: "attended" | "no_show" | null }
> The association confirms who actually turned up. A no-show is not paid; marking someone as attended on a completed
> match makes sure they have a pay line.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/attendance/route.ts` |

## `POST` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/control

> POST /api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/control
> Association-admin match control actions that the plain fixture PATCH does not cover:
>   { action: "change_teams", homeTeamId, awayTeamId, reason }
>   { action: "void", reason }   — cancels the match and clears any result
> Both require a written reason and are audited.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `results.manage` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Body validated by | `BodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/control/route.ts` |

## `GET | PUT` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/lineups/{teamId}

> GET/PUT /api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/lineups/[teamId]
> Match-day roster for one team in one fixture.
>
> Rules:
>  - A club can only see/change its own team's roster.
>  - Clubs may change it up to 5 minutes before the scheduled start; after the
>    match has started nothing can change (see lib/lineups/lineupLock.ts).
>  - Association admins may correct a roster later, but must give a reason; the
>    change is audited.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `team.roster`, `team.edit` |
| Access-matrix area | `competitions PUT` |
| Path parameters | `seasonCompetitionId`, `fixtureId`, `teamId` |
| Body validated by | `PutBodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/lineups/[teamId]/route.ts` |

## `PATCH` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/match-events

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `results.manage` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Body validated by | `PatchMatchEventsBodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/match-events/route.ts` |

## `GET` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/match-events-context

> GET .../fixtures/[fixtureId]/match-events-context
> Roster options + labels for the match-events admin UI (E6).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `results.manage` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/match-events-context/route.ts` |

## `POST | DELETE` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/match-events/event

> POST   .../fixtures/[fixtureId]/match-events/event   — add ONE event (safe to send twice)
> DELETE .../fixtures/[fixtureId]/match-events/event   — take ONE event off again (undo)
>
> Used by the phone scorer screen. Unlike the PATCH next door, which replaces the whole list, these change a
> single event, so two scorers (or a phone that reconnects) can never wipe each other's events out.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `results.manage` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/match-events/event/route.ts` |

## `PATCH` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/match-events/keeper

> PATCH .../fixtures/[fixtureId]/match-events/keeper { teamId, memberId }
> Say which of a team's goalkeepers is in goal now (when the keepers swap). Bonus attempts face this keeper.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `results.manage` |
| Access-matrix area | `fixtures PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/match-events/keeper/route.ts` |

## `PATCH` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/result

> PATCH /api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/result
> Result entry + (optional) approval workflow (E3, E7, E8).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `results.manage` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Body validated by | `BodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/result/route.ts` |

## `GET | POST` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/suggestions

> GET  .../fixtures/[fixtureId]/suggestions  — the AI suggestions waiting for this match, plus how accurate the source has been
> POST .../fixtures/[fixtureId]/suggestions  — confirm (optionally with corrections) or reject one suggestion
>
> A suggestion only becomes a match event when a person confirms it here, using the same checks as the scorer's own events.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `results.manage` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Body validated by | `FixtureMatchEventSchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/suggestions/route.ts` |

## `POST` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/umpire-assignment-check

> POST .../fixtures/[fixtureId]/umpire-assignment-check — F2 preview (no persistence).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Body validated by | `BodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/umpire-assignment-check/route.ts` |

## `POST` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/umpire-payments/lines

> POST .../umpire-payments/lines — create pending ledger rows from fixture + schedule.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Body validated by | `PostUmpirePaymentLinesBodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/umpire-payments/lines/route.ts` |

## `GET` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/{fixtureId}/umpire-payments/preview

> GET .../fixtures/[fixtureId]/umpire-payments/preview
> Preview honoraria from association schedule × fixture matchLevel × slot qualification.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `fees GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId`, `fixtureId` |
| Query parameters | `defaultQualificationTier` |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/[fixtureId]/umpire-payments/preview/route.ts` |

## `POST` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/generate

> POST /api/admin/season-competitions/[seasonCompetitionId]/fixtures/generate
> Round-robin fixture stub generation (E1).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Body validated by | `BodySchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/generate/route.ts` |

## `POST` /api/admin/season-competitions/{seasonCompetitionId}/fixtures/publish

> POST /api/admin/season-competitions/[seasonCompetitionId]/fixtures/publish
> Body: { published: boolean, round?: number }. Publishes or unpublishes every match of the competition (or one round).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/fixtures/publish/route.ts` |

## `GET | POST | PUT` /api/admin/season-competitions/{seasonCompetitionId}/official-pay

> /api/admin/season-competitions/{id}/official-pay
>   GET   → tournament fee settings, every official's pay line grouped by the association that pays, and each one's funding choice
>   PUT   { dailyFeeCents, perDiemCentsPerDay } → the tournament's standard daily fee and per diem (same for every official, any role)
>   POST  → create or refresh the pay lines (tournament: one per official; otherwise: competition-wide roles)
> Each official's own association pays and records it (see /api/admin/associations/{id}/tournament-official-costs).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `association.fees`, `selection.manage` |
| Access-matrix area | `fees GET`, `fees PUT`, `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/official-pay/route.ts` |

## `GET` /api/admin/season-competitions/{seasonCompetitionId}/officials

> GET /api/admin/season-competitions/[seasonCompetitionId]/officials
> Every match in the competition with its umpire slots (names resolved from the
> association's official register), plus the register itself for assignment.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `results.manage` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/officials/route.ts` |

## `GET | POST | DELETE` /api/admin/season-competitions/{seasonCompetitionId}/points-adjustments

> GET/POST/DELETE /api/admin/season-competitions/[seasonCompetitionId]/points-adjustments
> Ladder penalties / bonuses. Every change needs a reason and is audited.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `results.manage` |
| Access-matrix area | `fixtures GET`, `fixtures POST`, `fixtures DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Body validated by | `PostSchema`, `DeleteSchema` |
| Audit log | No |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/points-adjustments/route.ts` |

## `GET` /api/admin/season-competitions/{seasonCompetitionId}/squad

> GET /api/admin/season-competitions/[seasonCompetitionId]/squad[?teamId=]
> Without teamId: the teams playing in this competition.
> With teamId: that team's matches in this competition and every eligible
> player (active player-members of the team's club, plus anyone already named
> in one of its match-day lineups here).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `results.manage` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Query parameters | `teamId` |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/squad/route.ts` |

## `GET` /api/admin/season-competitions/{seasonCompetitionId}/standings

> GET /api/admin/season-competitions/[seasonCompetitionId]/standings
> Admin standings preview (includes unpublished fixtures too by default) (E4, E5, E8).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Query parameters | `includeUnpublished`, `includeRollups` |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/standings/route.ts` |

## `GET | POST | PUT | PATCH` /api/admin/season-competitions/{seasonCompetitionId}/supply

> /api/admin/season-competitions/{id}/supply
>   GET                          → what each participating association must supply, what it has, and any penalties
>   PUT   { umpires, technical, umpireMinLevel?, technicalMinLevel? } → set the obligation (when the competition is created)
>   POST  { associationId, kind: fine|team_suspension|points_deduction, reason, amountCents?|teamId?, points? } → propose a penalty
>   PATCH { penaltyId, outcome, reason, attendees, meetingAt?, teamId?, unit?, length?, fineCents?, points? } → record the panel's decision. Nothing is enforced until then.
>         A suspension runs for games or days; a fine is invoiced by the hosting association and recorded in its books; no further action is kept on record.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `selection.manage` |
| Access-matrix area | `fixtures GET`, `fixtures PUT`, `fixtures POST`, `fixtures PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/supply/route.ts` |

## `GET | POST | PUT | DELETE` /api/admin/season-competitions/{seasonCompetitionId}/technical

> /api/admin/season-competitions/{id}/technical   ({id} is a season competition or a representative tournament)
>   GET                              → requirements, appointments, open positions, the pool of officials, who is keen
>   PUT  { requirements, participatingAssociationIds? } → which roles are needed (set when it is created)
>   POST { roleKey, memberId }       → appoint someone from the pool to a competition-wide (or tournament) role
>   DELETE ?appointmentId=           → remove an appointment
> A tournament can also appoint umpires (role "umpire") from the participating associations' official registers.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `selection.manage` |
| Access-matrix area | `fixtures GET`, `fixtures PUT`, `fixtures POST`, `fixtures DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `seasonCompetitionId` |
| Query parameters | `appointmentId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/season-competitions/[seasonCompetitionId]/technical/route.ts` |

