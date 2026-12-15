# API: admin / selection / events

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/selection-events

> /api/admin/selection-events
>   GET  ?windowId=  sessions for a nomination window, with each nominee's attendance summary
>   POST            schedule a trial, training session or camp; accepted nominees are told

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams POST` |
| Query parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-events/route.ts` |

## `PATCH` /api/admin/selection-events/{eventId}

> PATCH /api/admin/selection-events/[eventId]
>   { action: "update", ...fields }            change title, times, venue, compulsory (administrator)
>   { action: "cancel", reason }               cancel; nominees are told (administrator)
>   { action: "attendance", marks: [{ nominationId, status, note?, exemptionId? }] }   administrator or panel member

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PATCH` |
| Path parameters | `eventId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/selection-events/[eventId]/route.ts` |

