# API: admin / insights

10 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/insights/{scopeType}/{scopeId}/access

> The reports this person may open here, and who can see each one. Used by the Insights page to show only what they may open.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports PUT` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/access/route.ts` |

## `GET | POST` /api/admin/insights/{scopeType}/{scopeId}/archive

> GET  /api/admin/insights/{club|association}/{id}/archive[?kind=]   — saved reports, newest first (no figures)
> POST same path { kinds?: [...], label?, year?, season?, minSquad? } — save today's figures so they can be reopened exactly as they were

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `kind` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/archive/route.ts` |

## `GET` /api/admin/insights/{scopeType}/{scopeId}/archive/{snapshotId}

> GET /api/admin/insights/{club|association}/{id}/archive/{snapshotId}[?format=csv|xlsx&sheet=0] — a saved report, exactly as it was.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `scopeType`, `scopeId`, `snapshotId` |
| Query parameters | `format`, `sheet` |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/archive/[snapshotId]/route.ts` |

## `GET | PUT` /api/admin/insights/{scopeType}/{scopeId}/leaving

> GET /api/admin/insights/{club|association}/{id}/leaving?season=2027 — people registered last season and not yet this season
>   (names, so it is a live list and is never archived).
> PUT same path { memberId, season, reason, note? } — record why someone did not come back ("" clears it).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/leaving/route.ts` |

## `GET` /api/admin/insights/{scopeType}/{scopeId}/pack

> GET /api/admin/insights/{club|association}/{id}/pack?year=&season= — one workbook for the board pack or AGM,
> with every report this person may see on its own sheet.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `scopeType`, `scopeId` |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/pack/route.ts` |

## `GET | PUT` /api/admin/insights/{scopeType}/{scopeId}/public-figures

> Which season totals this club or association shows on its public site (counts only), with a preview of what would show.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET`, `reports PUT` |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/public-figures/route.ts` |

## `GET` /api/admin/insights/{scopeType}/{scopeId}/report/{kind}

> GET /api/admin/insights/{club|association}/{id}/report/{sales|money|league|counts}
>   ?year=2027 (financial year) &season=2027 &from=&to= &minSquad=11 &format=json|csv|xlsx [&sheet=0]

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `scopeType`, `scopeId`, `kind` |
| Query parameters | `format`, `sheet` |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/report/[kind]/route.ts` |

## `GET | POST | DELETE` /api/admin/insights/{scopeType}/{scopeId}/schedules

> Reports emailed on a schedule.
> GET list this organisation's schedules · POST { kind, frequency, recipients[], linkDays } make one · DELETE ?scheduleId= remove one.
> Only reports that are safe to share by link can be scheduled; the person must be allowed to open that report themselves.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports GET`, `reports POST`, `reports DELETE` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `scheduleId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/schedules/route.ts` |

## `GET | POST | DELETE` /api/admin/insights/{scopeType}/{scopeId}/share

> Private view-only links to saved reports.
> GET list this organisation's links · POST { snapshotId, days } make one (the link is returned once) · DELETE ?shareId= switch one off.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `reports DELETE` |
| Path parameters | `scopeType`, `scopeId` |
| Query parameters | `shareId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/share/route.ts` |

## `PUT | DELETE` /api/admin/insights/{scopeType}/{scopeId}/targets

> PUT /api/admin/insights/{club|association}/{id}/targets { season } — lock in a season's player counts as the starting point
>   for growth targets (target +3%, above target +5%, stretch +10% a year). DELETE clears it, so the current season is used.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `scopeType`, `scopeId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/insights/[scopeType]/[scopeId]/targets/route.ts` |

