# API: admin / ballots

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/ballots

> POST /api/admin/ballots
>
> Create a ballot from a closed nomination window.
> - Validates window is closed + workflow === "ballot"
> - Snapshots the eligible voter list based on electorateType
> - Sets all "pending" nominations for the window to "on-ballot"
> - Transitions the window to "balloting"
>
> GET /api/admin/ballots?windowId=...
> - List ballots for a window (admin only)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `comms POST` |
| Query parameters | `windowId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/ballots/route.ts` |

## `GET` /api/admin/ballots/{ballotId}

> GET /api/admin/ballots/[ballotId]
>
> Returns ballot details with candidate nominations and (if eligible) whether
> the caller has already voted.
>
> Admins also get the vote-count breakdown when ballot is closed/completed.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Path parameters | `ballotId` |
| Source | `app/api/admin/ballots/[ballotId]/route.ts` |

## `POST` /api/admin/ballots/{ballotId}/close

> POST /api/admin/ballots/[ballotId]/close
>
> Close a ballot, tally votes, and determine the outcome.
>
> Outcomes:
>   winner   → one candidate has the most votes
>              - that nomination becomes "elected"
>              - all others become "unsuccessful"
>              - a role_request document is inserted (status: "approved") so the
>                election result has a full audit trail in the role-requests system
>              - the winner's linkedRoleRequestId is stamped on the nomination
>              - the winner's role is directly assigned to their user/member document
>              - window moves to "completed"
>
>   deadlock → two or more candidates are tied at the top
>              - if ballotNumber === 1: a second ballot is auto-created with only
>                the tied candidates; voter invitation emails are re-sent
>              - if ballotNumber === 2: window moves to "completed" with out

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `selection.manage` |
| Access-matrix area | `comms POST` |
| Path parameters | `ballotId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/ballots/[ballotId]/close/route.ts` |

## `POST` /api/admin/ballots/{ballotId}/vote

> POST /api/admin/ballots/[ballotId]/vote
>
> Cast a vote in an open ballot.
> - One vote per eligible voter per ballot.
> - Vote is private — other voters cannot see the breakdown while ballot is open.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `comms POST` |
| Path parameters | `ballotId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/ballots/[ballotId]/vote/route.ts` |

## `GET` /api/admin/ballots/mine

> GET /api/admin/ballots/mine
>
> Ballots the signed-in person can see: ballots they are an eligible voter in, plus (for people who manage
> selection) ballots whose nomination window belongs to an organisation they have access to.

| | |
|---|---|
| Access | Any signed-in user |
| Source | `app/api/admin/ballots/mine/route.ts` |

