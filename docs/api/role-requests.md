# API: role / requests

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/role-requests

> POST /api/role-requests
>
> Submit a role assignment request.
> Can be called by:
>   - A member submitting their own registration (player, umpire, volunteer, etc.)
>   - An admin submitting on behalf of a member
>
> The endpoint determines whether a fee is required (from ROLE_DEFINITIONS),
> then sets the initial status:
>   fee required  → "pending_payment"
>   no fee        → "awaiting_approval"
>
> GET /api/role-requests?memberId=...
> List all requests for a given member (for the portal "My Registrations" view).

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `box`, `memberId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/role-requests/route.ts` |

## `POST` /api/role-requests/{requestId}/guardian

> POST /api/role-requests/{requestId}/guardian   { action: "approve" | "refuse" }
>
> A parent/guardian of an under-18 decides on their role request. Approval lets an administrator approve it;
> refusal closes the request.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `requestId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/role-requests/[requestId]/guardian/route.ts` |

