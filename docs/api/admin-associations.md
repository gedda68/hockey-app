# API: admin / associations

62 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/associations

> Associations API with hierarchical filtering + comprehensive validation

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.view`, `association.create` |
| Access-matrix area | `settings POST` |
| Scope check | association must be within the caller's reach |
| Query parameters | `status`, `level`, `parentId`, `search`, `page`, `limit`, `simple` |
| Body validated by | `AssociationSchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/route.ts` |

## `GET | PUT | DELETE` /api/admin/associations/{associationId}

> FINAL FIX: Make fee dates nullable

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.view`, `association.edit`, `association.delete` |
| Access-matrix area | `settings PUT`, `settings DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `AssociationSchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/ad-rules

> GET/PUT /api/admin/associations/[associationId]/ad-rules
> Kinds of sponsor this association keeps off the sponsor bars at and beneath it.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.settings` |
| Access-matrix area | `settings GET`, `settings PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/ad-rules/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/affiliation

> GET/PUT /api/admin/associations/[associationId]/affiliation
> The yearly affiliation fee per member (junior, senior, masters) and the invoices raised from it.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees GET`, `fees PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/affiliation/route.ts` |

## `POST` /api/admin/associations/{associationId}/affiliation/generate

> POST /api/admin/associations/[associationId]/affiliation/generate  { year }
> Raises the year's affiliation invoice for every club (or, with target "associations", every association directly below) that does not have one yet.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/affiliation/generate/route.ts` |

## `POST` /api/admin/associations/{associationId}/affiliation/settle

> POST /api/admin/associations/[associationId]/affiliation/settle  { invoiceId, action: "paid"|"waived", paidDate?, note? }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/affiliation/settle/route.ts` |

## `PUT` /api/admin/associations/{associationId}/colors

> API for updating association brand colors

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.settings` |
| Access-matrix area | `settings PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `ColorSchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/colors/route.ts` |

## `GET | PATCH` /api/admin/associations/{associationId}/communications

> GET/PATCH /api/admin/associations/[associationId]/communications
> Epic O2 — per-association communication hub (digest prefs + fixture email supplement + push topics).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms GET`, `comms PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `PatchCommunicationHubSettingsSchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/communications/route.ts` |

## `GET` /api/admin/associations/{associationId}/competition-panel

> GET /api/admin/associations/[associationId]/competition-panel?season=2026
> Overview of every competition the association runs in a season.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `results.manage`, `results.approve` |
| Access-matrix area | `competitions GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `seasonCompetitionId`, `season` |
| Source | `app/api/admin/associations/[associationId]/competition-panel/route.ts` |

## `GET` /api/admin/associations/{associationId}/dashboard

> /api/admin/associations/[associationId]/dashboard
>   GET  what the association needs to look at (nominations closing, waiting decisions, fees owed by clubs, meetings, tournaments),
>        the next events, and its numbers this season and over all time.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Source | `app/api/admin/associations/[associationId]/dashboard/route.ts` |

## `GET` /api/admin/associations/{associationId}/division-team-overview

> GET — N4 registrar view: season competitions, divisions, and teams under member clubs
> (canonical `seasonCompetitionId` / `competitionDivisionId` vs legacy `competition` string).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `seasonCompetitionId` |
| Source | `app/api/admin/associations/[associationId]/division-team-overview/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/draft

> /api/admin/associations/[associationId]/draft
>   GET   settings, the drafts (newest first), and for the chosen draft: the pool (ranked), order and picks, trades, exemption
>         requests, contracts. ?ladder=1 also proposes the order from last season's ladders.
>   POST  { action: "settings", ...settings }                               switch the draft on and set its rules
>         { action: "create", season, seasonEnd, nextSeasonStart }          set up this cycle's draft and its window
>         { action: "order", draftId, worstFirst?: string[] }               draw the order (weighted lottery for the bottom clubs)
>         { action: "score", draftId, entryId, skill, history, other }      a panel member scores a player
>         { action: "exempt", entryId, decision, clubId? }                  decide a hardship request
>         { action: "start" | "complete", draftId }                          ru

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures`, `team.edit` |
| Access-matrix area | `competitions GET`, `competitions POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `draftId`, `ladder` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/draft/route.ts` |

## `POST` /api/admin/associations/{associationId}/draw

> POST /api/admin/associations/[associationId]/draw
> Body: { divisions: [{ seasonCompetitionId, teamIds }], startDate, slotTimes, ... , apply?, applyUmpires? }
> Without apply it returns the proposed draw (all divisions together), its clashes and suggested umpires, and saves nothing.
> With apply it rebuilds the plan on the server and saves unpublished fixtures (and umpire allocations if asked).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/draw/route.ts` |

## `GET` /api/admin/associations/{associationId}/duplicates

> GET /api/admin/associations/[associationId]/duplicates
> People in this association's clubs who look like the same person, and recent merges that can still be undone.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view` |
| Access-matrix area | `members GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Source | `app/api/admin/associations/[associationId]/duplicates/route.ts` |

## `POST` /api/admin/associations/{associationId}/duplicates/merge

> POST /api/admin/associations/[associationId]/duplicates/merge  { survivorId, loserId }
> Merges the second record into the first. Undo is available for 30 days.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.delete` |
| Access-matrix area | `members DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/duplicates/merge/route.ts` |

## `POST` /api/admin/associations/{associationId}/duplicates/undo

> POST /api/admin/associations/[associationId]/duplicates/undo  { mergeId }
> Puts both records back as they were before the merge (within the undo window, and only if the kept record is unchanged).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.delete` |
| Access-matrix area | `members DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/duplicates/undo/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/entry-windows

> Association side: open or close team entries for a season competition.
>   GET   → every season competition of this association with its entry window (if any) and how many entries it has
>   POST  { seasonCompetitionId, opensAt?, closesAt?, entryFeeCents, note?, status: "open" | "closed" }  → set the window

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions GET`, `competitions POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/entry-windows/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/fantasy

> Association side: the fantasy league.
>   GET   → every season competition of this association with its league settings (if any) and how many fans have joined
>   POST  { seasonCompetitionId, enabled, name?, rules?, squad?: { enabled, cap }, sponsors?: [{ name, logoUrl?, url? }] (up to 3, https only) }  → switch the league on or off, set its rules and sponsors

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions GET`, `competitions POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/fantasy/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/fantasy/reports

> Association side: reported nicknames in this association's fantasy leagues.
>   GET  → one row per reported person per league (reporters are never named)
>   POST { reportId, action: "hide" | "unhide" | "dismiss" } → hide the person from this league's boards, put them back, or dismiss the reports

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions GET`, `competitions POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/fantasy/reports/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/fees

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees GET`, `fees PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/fees/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/finance/accounts

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `reports.financial` |
| Access-matrix area | `fees GET`, `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `CreateFinanceAccountBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/finance/accounts/route.ts` |

## `PATCH | DELETE` /api/admin/associations/{associationId}/finance/accounts/{accountId}

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `reports.financial` |
| Access-matrix area | `fees PATCH`, `fees DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId`, `accountId` |
| Body validated by | `PatchFinanceAccountBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/finance/accounts/[accountId]/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/finance/cost-centres

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `reports.financial` |
| Access-matrix area | `fees GET`, `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `CreateCostCentreBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/finance/cost-centres/route.ts` |

## `PATCH | DELETE` /api/admin/associations/{associationId}/finance/cost-centres/{costCentreId}

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `reports.financial` |
| Access-matrix area | `fees PATCH`, `fees DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId`, `costCentreId` |
| Body validated by | `PatchCostCentreBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/finance/cost-centres/[costCentreId]/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/finance/expense-ledger

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `reports.financial` |
| Access-matrix area | `fees GET`, `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `from`, `to`, `limit` |
| Body validated by | `CreateExpenseLedgerEntryBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/finance/expense-ledger/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/finance/income-ledger

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `reports.financial` |
| Access-matrix area | `fees GET`, `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `from`, `to`, `limit` |
| Body validated by | `CreateIncomeLedgerEntryBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/finance/income-ledger/route.ts` |

## `GET` /api/admin/associations/{associationId}/league-builder-teams

> GET — teams under member clubs of this association (for league fixture generation UI).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `competitions GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Source | `app/api/admin/associations/[associationId]/league-builder-teams/route.ts` |

## `GET` /api/admin/associations/{associationId}/match-reports

> GET /api/admin/associations/[associationId]/match-reports?seasonCompetitionId=&dateFrom=&dateTo=
> Which matches have an umpire report handed in, which are still due, and any incidents the umpires raised.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `seasonCompetitionId`, `dateFrom`, `dateTo` |
| Source | `app/api/admin/associations/[associationId]/match-reports/route.ts` |

## `GET` /api/admin/associations/{associationId}/mentor-reports

> GET /api/admin/associations/[associationId]/mentor-reports?umpireId=
> Handed-in mentor reports for the association, with each umpire's average rating.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Source | `app/api/admin/associations/[associationId]/mentor-reports/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/news-flowdown

> GET/PUT /api/admin/associations/[associationId]/news-flowdown
> What of this association's news flows down to the clubs and associations beneath it.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.settings` |
| Access-matrix area | `settings GET`, `settings PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/news-flowdown/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/official-register

> GET/POST /api/admin/associations/[associationId]/official-register (F1 baseline).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees GET`, `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `PostOfficialRegisterBodySchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/official-register/route.ts` |

## `PATCH | DELETE` /api/admin/associations/{associationId}/official-register/{recordId}

> PATCH/DELETE .../official-register/[recordId]

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees PATCH`, `fees DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId`, `recordId` |
| Body validated by | `PatchOfficialRegisterBodySchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/official-register/[recordId]/route.ts` |

## `POST` /api/admin/associations/{associationId}/official-register/import

> POST .../official-register/import — bulk create (F1 follow-up).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `BulkOfficialRegisterImportSchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/official-register/import/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/official-rules

> /api/admin/associations/{id}/official-rules   GET   PUT { minGapMinutes, tournamentExclusive, enforcement, travelGapMinutes, maxVenuesPerDay }
> How this association rations its officials' time. Used by the allocation check and the draw suggestions.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET`, `fixtures PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/official-rules/route.ts` |

## `GET` /api/admin/associations/{associationId}/officiating-report

> GET /api/admin/associations/[associationId]/officiating-report (F5 + follow-up).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `seasonCompetitionId`, `dateFrom`, `dateTo`, `format` |
| Source | `app/api/admin/associations/[associationId]/officiating-report/route.ts` |

## `GET` /api/admin/associations/{associationId}/oversight

> /api/admin/associations/[associationId]/oversight
>   GET                 every club under this association (and its sub-associations): counts, open incident and case counts,
>                       and setup progress for organisations still being set up. Counts only, never people.
>   GET ?clubId=x       one club's compliance checks as counts and a traffic light (no names, no detail)
> A parent body sees how its clubs are doing, not their private records.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `clubId` |
| Source | `app/api/admin/associations/[associationId]/oversight/route.ts` |

## `GET` /api/admin/associations/{associationId}/partner-click-stats

> GET — O4 aggregated partner strip clicks (renewal / sponsorship conversations).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `from`, `to` |
| Source | `app/api/admin/associations/[associationId]/partner-click-stats/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/pitch-calendar-entries

> GET/POST — Epic V3 admin: training / private pitch blocks (public calendar never exposes hire details).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `venues GET`, `venues POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `from`, `to` |
| Body validated by | `CreatePitchCalendarEntryBodySchema`, `PitchCalendarEntryDocSchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/pitch-calendar-entries/route.ts` |

## `PATCH | DELETE` /api/admin/associations/{associationId}/pitch-calendar-entries/{entryId}

> PATCH/DELETE — Epic V3 pitch calendar entries (full body replace on PATCH).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `venues PATCH`, `venues DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId`, `entryId` |
| Body validated by | `CreatePitchCalendarEntryBodySchema`, `PitchCalendarEntryDocSchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/pitch-calendar-entries/[entryId]/route.ts` |

## `GET` /api/admin/associations/{associationId}/player-clashes

> GET /api/admin/associations/[associationId]/player-clashes?days=14
> Players down for two teams on matches that overlap or fall on the same day, in the next N days.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.view` |
| Access-matrix area | `members GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `days` |
| Source | `app/api/admin/associations/[associationId]/player-clashes/route.ts` |

## `GET` /api/admin/associations/{associationId}/publishing

> GET /api/admin/associations/[associationId]/publishing?season=2027
> Every competition of a season with its status and how many matches of each round are published.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `competitions GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `season` |
| Source | `app/api/admin/associations/[associationId]/publishing/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/roster-divisions

> GET/PUT — association-published roster division slots for a season (governs which triples clubs may roster).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.view`, `competitions.manage`, `association.edit` |
| Access-matrix area | `competitions GET`, `competitions PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `season` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/roster-divisions/route.ts` |

## `GET` /api/admin/associations/{associationId}/season-competitions

> GET /api/admin/associations/[associationId]/season-competitions
> Minimal list for treasurer / honoraria UI (association.fees).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees`, `competitions.manage`, `competitions.fixtures`, `results.manage` |
| Access-matrix area | `competitions GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Source | `app/api/admin/associations/[associationId]/season-competitions/route.ts` |

## `POST` /api/admin/associations/{associationId}/season-rollover

> POST /api/admin/associations/[associationId]/season-rollover
>
> W5 — Automated season rollover (admin-confirmed).
>
> At (or just after) season start, associations need two things:
>  1) Deactivate last season's seasonal role assignments (members.roles[] entries with expiresAt/seasonYear)
>  2) Create renewal role_requests for the new season (so approvals + fee collection are queued)
>
> This endpoint is designed to be safe:
> - Requires registration.manage + association scope access
> - Supports dryRun mode (no writes)
> - Dedupes in-flight renewals (won't create duplicates)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `registration.manage` |
| Access-matrix area | `settings POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/season-rollover/route.ts` |

## `POST` /api/admin/associations/{associationId}/season-rollover/age-moves

> POST /api/admin/associations/[associationId]/season-rollover/age-moves   { fromSeason: "2026", apply?: boolean }
> Works out, for each player on last season's age teams, which next-season team they belong in once the new season's ages
> apply (Under 14 players who turn 15 go to Under 16, and so on). Without apply it only returns the plan. With apply it adds
> each player to the next-season team the plan named (created earlier by the competitions rollover); nobody is removed from
> last season's teams, anyone already on the team is skipped, and players with no matching team are listed, not placed.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage` |
| Access-matrix area | `competitions POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/season-rollover/age-moves/route.ts` |

## `POST` /api/admin/associations/{associationId}/season-rollover/competitions

> POST /api/admin/associations/[associationId]/season-rollover/competitions
>   { fromSeason: "2026", apply?: boolean, feePercent?: number, includeFees?: boolean,
>     seasonCompetitionIds?: string[], options?: { [seasonCompetitionId]: { mode: "same"|"tiers", promote, relegate, stay?: teamId[] } } }
> Promotion and relegation is optional. A competition that has switched it on starts with its own numbers; the options
> above override them, and "stay" keeps named teams in their division.
> Without apply it only returns the plan. With apply it creates exactly what the plan lists, recomputed on the server:
> the next season's competitions (as drafts), their teams (empty rosters) and the next season's fees. Nothing is
> overwritten: anything that already exists is skipped. Member renewals stay on the existing season-rollover route.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage` |
| Access-matrix area | `competitions POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/season-rollover/competitions/route.ts` |

## `GET` /api/admin/associations/{associationId}/season-setup

> GET /api/admin/associations/[associationId]/season-setup?seasonCompetitionId=
> The setup checklist for each of the association's open season competitions (or one of them).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `competitions GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `seasonCompetitionId` |
| Source | `app/api/admin/associations/[associationId]/season-setup/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/selection-policy

> GET/PUT — team selection & movement policy for one association (national / state / metro tier).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.view`, `association.edit`, `association.settings`, `competitions.manage` |
| Access-matrix area | `settings PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/selection-policy/route.ts` |

## `PATCH` /api/admin/associations/{associationId}/status

> PATCH /api/admin/associations/[associationId]/status  { active: boolean, reason?: string, cascade?: boolean }
> Deactivate or reactivate an association. Only an administrator of its PARENT association (or a super-admin) may do so,
> so an association cannot switch itself off. Deactivating one that still has active clubs or child associations needs
> cascade: true, which deactivates those too. Nothing is deleted.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/status/route.ts` |

## `GET | PATCH` /api/admin/associations/{associationId}/team-entries

> Association side: review team entries.
>   GET   ?seasonCompetitionId=&status=   → entries for this association's competitions, with the club's name
>   PATCH { entryIds: string[], decision, note? } does the same for several entries at once (up to 100).
>   PATCH { entryId, decision: "approve" | "decline" | "waitlist", note?, divisionId? }
>         Approving places the team in the division and invoices the club the entry fee. Declining or waitlisting needs a reason.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `competitions GET`, `competitions PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `seasonCompetitionId`, `status` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/team-entries/route.ts` |

## `PATCH` /api/admin/associations/{associationId}/teams/{teamId}/league-context

> PATCH — N4: set `seasonCompetitionId` / `competitionDivisionId` (and optional legacy label sync)
> for a team in a member club, without going through the club-scoped team PUT.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings PATCH` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId`, `teamId` |
| Body validated by | `BodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/teams/[teamId]/league-context/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/technical-pay-schedule

> GET/PUT /api/admin/associations/[associationId]/technical-pay-schedule
> What each technical role is paid per match, by level. Like the umpire schedule.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees GET`, `fees PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/technical-pay-schedule/route.ts` |

## `GET | POST | DELETE` /api/admin/associations/{associationId}/technical-register

> /api/admin/associations/{id}/technical-register
>   GET                         → { roles, entries }
>   POST { memberId, roleKeys } → add a person, or change their roles
>   DELETE ?registerId=         → take someone off the register (kept on file, marked inactive)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET`, `fixtures POST`, `fixtures DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `registerId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/technical-register/route.ts` |

## `GET` /api/admin/associations/{associationId}/technical-register/people

> GET /api/admin/associations/{id}/technical-register/people?q=sam — members of this association (its own and its clubs')
> who could be added to the technical officials register.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `q` |
| Source | `app/api/admin/associations/[associationId]/technical-register/people/route.ts` |

## `PUT` /api/admin/associations/{associationId}/technical-register/roles

> PUT /api/admin/associations/{id}/technical-register/roles  { roles: [{ label }] }
> The list of technical official roles this association uses. A role someone still holds cannot be removed.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/technical-register/roles/route.ts` |

## `GET | PUT | PATCH` /api/admin/associations/{associationId}/tournament-official-costs

> /api/admin/associations/{id}/tournament-official-costs
> What this association owes for its officials at tournaments (and for competition roles it hosts): the daily fee, per diem,
> travel, accommodation and other costs. Another association's official at our tournament is that association's to pay.
>   GET                          → the lines this association pays, and how it is covering them
>   PATCH { payId, days?, perDiemCents?, travelCents?, accommodationCents?, otherCents?, action?: "approve"|"paid" }
>   PUT   { seasonCompetitionId, mode: "annual_fees"|"player_levy", playerCount? } → cover it from annual fees, or a levy on representing players

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees GET`, `fees PATCH`, `fees PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/tournament-official-costs/route.ts` |

## `GET | PATCH | DELETE` /api/admin/associations/{associationId}/umpire-payment-lines

> GET/PATCH/DELETE /api/admin/associations/[associationId]/umpire-payment-lines

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees GET`, `fees PATCH`, `fees DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `status`, `seasonCompetitionId`, `format`, `limit` |
| Body validated by | `PatchUmpirePaymentLinesBodySchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/umpire-payment-lines/route.ts` |

## `POST` /api/admin/associations/{associationId}/umpire-payment-lines/reprice

> POST /api/admin/associations/[associationId]/umpire-payment-lines/reprice  { apply?: boolean }
> Without apply it only reports what would change. Re-prices pending automatic lines to the official's current credential.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/umpire-payment-lines/reprice/route.ts` |

## `GET | PUT` /api/admin/associations/{associationId}/umpire-payment-schedule

> GET/PUT /api/admin/associations/[associationId]/umpire-payment-schedule
> Tiered umpire match fees: qualification × match level (F4).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.fees` |
| Access-matrix area | `fees GET`, `fees PUT` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Body validated by | `PutUmpirePaymentScheduleBodySchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/umpire-payment-schedule/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/venues

> GET/POST — Epic V1 association venue + pitch master data.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `venues GET`, `venues POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `status` |
| Body validated by | `CreateAssociationVenueBodySchema`, `AssociationVenueSchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/venues/route.ts` |

## `GET | PATCH | DELETE` /api/admin/associations/{associationId}/venues/{venueId}

> GET/PATCH/DELETE — single association venue (Epic V1).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `venues GET`, `venues PATCH`, `venues DELETE` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId`, `venueId` |
| Body validated by | `PatchAssociationVenueBodySchema` |
| Audit log | No |
| Source | `app/api/admin/associations/[associationId]/venues/[venueId]/route.ts` |

## `GET | POST` /api/admin/associations/{associationId}/weather-closures

> /api/admin/associations/[associationId]/weather-closures
>   GET  ?day=YYYY-MM-DD   the grounds with matches that day and how many each (to choose from)
>   POST { day, venueName?, pitchId?, action: "postponed" | "cancelled" | "reinstate", reason?, note?, dryRun? }
> Postpones or cancels every match not yet started at that ground on that day (or puts them back on), and tells the players,
> guardians, appointed officials and followers. dryRun lists the matches without changing anything.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `competitions.manage`, `competitions.fixtures` |
| Access-matrix area | `fixtures GET`, `fixtures POST` |
| Scope check | association must be within the caller's reach |
| Path parameters | `associationId` |
| Query parameters | `day` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/associations/[associationId]/weather-closures/route.ts` |

