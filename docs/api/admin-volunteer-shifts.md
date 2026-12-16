# API: admin / volunteer / shifts

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/volunteer-shifts

> GET  /api/admin/volunteer-shifts?clubId=   → the club's shifts (a week back and onward) with who is on each
> POST /api/admin/volunteer-shifts           → create a shift, optionally repeated weekly { kind, label?, date, startTime, endTime, slots, location?, notes?, repeatWeeks? }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `volunteers POST` |
| Query parameters | `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/volunteer-shifts/route.ts` |

## `POST | PUT | DELETE` /api/admin/volunteer-shifts/{id}

> PUT    /api/admin/volunteer-shifts/<id>   → change time, people needed, location, notes
> POST   { action: "assign", memberId } | { action: "remove", signupId }
> DELETE                                      → cancel the shift (its volunteers drop off)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `volunteers PUT`, `volunteers POST`, `volunteers DELETE` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/volunteer-shifts/[id]/route.ts` |

## `POST` /api/admin/volunteer-shifts/from-fixtures

> POST /api/admin/volunteer-shifts/from-fixtures
> { from, to, templates: [{ kind: "canteen"|"scoring"|"ground_setup", enabled, slots }], dryRun?, clubId? }
> Plans canteen, scoring and ground set-up shifts around the club's home matches. dryRun only reports; otherwise creates them.
> Matches that already have their shifts (from an earlier run) are skipped.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `volunteers POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/volunteer-shifts/from-fixtures/route.ts` |

## `GET` /api/admin/volunteer-shifts/members

> GET /api/admin/volunteer-shifts/members?q=&clubId= → club members matching a name, to put on a shift.

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `clubId`, `q` |
| Source | `app/api/admin/volunteer-shifts/members/route.ts` |

## `POST` /api/admin/volunteer-shifts/sync-fixtures

> POST /api/admin/volunteer-shifts/sync-fixtures   { dryRun?, clubId? }
> Checks the club's automatically planned shifts against its home fixtures as they are now.
>   moved      the match changed time or ground: the shift is updated and its volunteers are emailed
>   cancelled  the match is off or on another day: the shift is cancelled and its volunteers are emailed
>   missing    shifts the plan would add (use "Plan shifts from fixtures" to create them): reported only
> dryRun only reports. Hand-made shifts (no autoKey) are never touched.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `volunteers POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/volunteer-shifts/sync-fixtures/route.ts` |

