# API: admin / meetings

7 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/meetings

> GET  /api/admin/meetings              → this club or association's meetings (newest first) and the positions it can fill
> POST /api/admin/meetings              { kind, purpose, title?, meetingAt, location?, onlineLink?, description?, quorum?, positions[] }
> Needs Users & Roles at Edit or above (the Secretary and President have it).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/meetings/route.ts` |

## `GET | PATCH` /api/admin/meetings/{id}

> GET   /api/admin/meetings/[id]   → the meeting, its nominations (private eligibility result for managers) and RSVP counts
> PATCH /api/admin/meetings/[id]   { action: "update" | "send-notice" | "cancel" | "run-check" | "publish-candidates" | "set-minutes", ... }
>   send-notice        checks the notice period, opens nominations, and makes the club-wide pop-up appear
>   run-check          the Returning Officer's eligibility check; nominees found ineligible are told privately
>   publish-candidates shows the valid candidate list to members

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/meetings/[id]/route.ts` |

## `GET` /api/admin/meetings/{id}/minutes

> GET /api/admin/meetings/[id]/minutes
> The structured part of the minutes, ready to paste into the minutes document: meeting type, date and place, chair,
> attendance and quorum, each election (position, nominees, method, who was elected, term start and end) and each
> vacancy as its public reason only. Disciplinary details never appear here.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Source | `app/api/admin/meetings/[id]/minutes/route.ts` |

## `POST | PATCH` /api/admin/meetings/{id}/nominations

> POST  /api/admin/meetings/[id]/nominations   { positionId, nomineeId, nominatorId, seconderId, route?: "notified" | "floor" }
>   The Returning Officer or Secretary records a nomination (a paper form, or from the floor on the day).
>   Floor nominations are checked on the spot; an ineligible nominee is ruled out without a public reason.
> PATCH { nominationId, action: "withdraw" }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST`, `comms PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/meetings/[id]/nominations/route.ts` |

## `POST` /api/admin/meetings/{id}/results

> POST /api/admin/meetings/[id]/results
>   { results: [{ positionId, method: "unopposed" | "ballot" | "floor" | "vacant", electedIds: ["MBR-…"], voteCounts?: {memberId: n} }] }
> The Returning Officer's declared results. Each elected person is invited to the role (they accept it as usual) with a
> term that ends at the close of the AGM in the final year, or at the end of the vacated term for a casual fill.
> A returning holder has their term extended. Positions nobody filled are recorded as vacant for a special meeting.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/meetings/[id]/results/route.ts` |

## `POST` /api/admin/meetings/{id}/results/complete

> POST /api/admin/meetings/[id]/results/complete  { nominationId, memberId }
> An elected nominee who wasn't a member has now joined the club. Link their membership and give them the role for the
> term that was declared. They must be a current financial member.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/meetings/[id]/results/complete/route.ts` |

## `GET` /api/admin/meetings/positions-due

> GET /api/admin/meetings/positions-due?meetingAt=ISO
> The Secretary's positions-due report: every annual position, plus term positions whose holder's term ends at or
> before this meeting, with who holds them now. Positions with no holder are listed as vacant.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `meetingAt` |
| Source | `app/api/admin/meetings/positions-due/route.ts` |

