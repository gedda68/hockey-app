# API: admin / nominations

8 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/nominations

> GET  - list nominations (filter by season, ageGroup, clubId, status)
> POST - create a new nomination

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.view`, `selection.manage` |
| Access-matrix area | `teams POST` |
| Scope check | club must be within the caller's reach |
| Query parameters | `season`, `ageGroup`, `clubId`, `status`, `playerId`, `memberId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/nominations/route.ts` |

## `PATCH | DELETE` /api/admin/nominations/{id}

> PATCH  /api/admin/nominations/[id]
>   action: "accept"              → approve nomination, auto-create role_request if position nom
>   action: "reject"              → reject with required notes
>   action: "reopen"              → restore a rejected / withdrawn nomination to pending
>   action: "withdraw"            → nominator / nominee withdraws
>   action: "accept-third-party"  → nominee accepts a nomination made on their behalf
>   action: "decline-third-party" → nominee declines, moves to withdrawn
>   action: "finalise-rep-team"   → selector marks the whole age group/window as finalised
>
> DELETE /api/admin/nominations/[id]  — remove (draft / pending only)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view`, `registration.manage`, `selection.manage` |
| Access-matrix area | `teams PATCH`, `teams DELETE` |
| Path parameters | `id` |
| Audit log | No |
| Source | `app/api/admin/nominations/[id]/route.ts` |

## `PATCH` /api/admin/nominations/{id}/fee

> PATCH /api/admin/nominations/[id]/fee
>   { action: "mark_paid", method?, reference? }   record a payment taken outside the app (cash, bank transfer)
>   { action: "waive", reason }                    waive the fee (administrator, not the nominee, written reason)
>   { action: "mark_refunded", note? }             after a flagged refund has been paid back
> The payment record behind the fee is updated too, so it shows correctly wherever payments are listed.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/nominations/[id]/fee/route.ts` |

## `GET` /api/admin/nominations/available

> GET - Return all currently open nomination opportunities with tournament info

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.view` |
| Query parameters | `season` |
| Source | `app/api/admin/nominations/available/route.ts` |

## `GET` /api/admin/nominations/eligible

> GET - return members who are age-eligible for a given ageGroup + season,
>       optionally filtered by clubId. Flags already-nominated members.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.view` |
| Scope check | club must be within the caller's reach |
| Query parameters | `season`, `ageGroup`, `clubId` |
| Source | `app/api/admin/nominations/eligible/route.ts` |

## `GET | PUT` /api/admin/nominations/periods

> GET – return nomination periods (optionally filtered by season / ageGroup)
> PUT – upsert (create or update) a nomination period — allows admins to
>       override the start/end dates that were auto-calculated from the tournament

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.view`, `selection.manage` |
| Access-matrix area | `teams PUT` |
| Query parameters | `season`, `ageGroup` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/nominations/periods/route.ts` |

## `POST` /api/admin/nominations/submit

> POST /api/admin/nominations/submit
>
> Submit a nomination against a NominationWindow with full eligibility enforcement.
> Supports self-nominations and third-party nominations.
>
> Body:
>   windowId          — required
>   nomineeId         — memberId or userId of the nominee
>   nomineeType       — "member" | "user"
>   nominatedBy       — userId of nominator (optional — if absent, assumes self-nomination)
>   nominatedByName   — display name of nominator
>   statement         — required if window.requiresStatement
>   preferredGrade    — for grade-pref windows only
>   notes             — optional

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.nominate`, `registration.manage`, `selection.manage` |
| Access-matrix area | `teams POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/nominations/submit/route.ts` |

## `POST` /api/admin/nominations/windows/{windowId}/close

> POST /api/admin/nominations/windows/[windowId]/close
>
> Closes an open nomination window — transitioning status from "open" to
> "closed" so that a ballot (for ballot-workflow windows) or manual selection
> (for approval-workflow windows) can proceed.
>
> ── Validation ────────────────────────────────────────────────────────────────
>   • Window must exist and be in "open" status.
>   • Caller must have selection.manage permission AND resource access to the
>     window's scope (club or association).
>
> ── What it does ──────────────────────────────────────────────────────────────
>   • Sets status → "closed"
>   • Records closedAt (ISO) and closedBy (session userId)
>   • Returns the updated window document
>
> ── What it does NOT do ───────────────────────────────────────────────────────
>   • It does not create a ballot — that is a separate POST /api/admin/ballots
>     call so the admin can confirm candidate list

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `teams POST` |
| Path parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/nominations/windows/[windowId]/close/route.ts` |

