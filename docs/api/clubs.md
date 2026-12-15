# API: clubs

19 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | PUT | DELETE` /api/clubs

> ADMIN API — clubs for the admin panel (legacy path; /api/admin/clubs is the current one).
> Every method needs a sign-in and the matching club permission, and only ever touches clubs inside the caller's
> own association(s) or their own club. A super administrator sees everything.
>
> Public club directory (name, slug, logo only) → GET /api/public/clubs

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `club.view`, `club.create`, `system.manage`, `club.edit`, `club.delete` |
| Access-matrix area | `settings POST`, `settings PUT`, `settings DELETE` |
| Scope check | association, club must be within the caller's reach |
| Query parameters | `status`, `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/route.ts` |

## `GET` /api/clubs/{clubId}

> Get a club document by slug or id.
>
> Field naming note:
>   - URL param: :clubId  (can be a slug OR the club's `id` string)
>   - DB field `slug`     — canonical URL identifier (e.g. "commercial-hc")
>   - DB field `id`       — short identifier used internally (e.g. "CHC")
>   - DB field `name`     — human-readable name (never used as URL key)
>
> The `title` field is legacy JSON data that predates the MongoDB migration.
> New documents should use `name` exclusively.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Source | `app/api/clubs/[clubId]/route.ts` |

## `GET` /api/clubs/{clubId}/invites/{token}

> GET /api/clubs/[clubId]/invites/[token]
>
> Public (no auth required) — validates an invite token and returns the
> information the self-registration wizard needs to render Steps 1–4:
>
>   • Club name, slug, and season year (pre-fills wizard header)
>   • Resolved role options with fee data (drives Step 3 role selector)
>
> Token validation rules:
>   1. Token must exist in club_invite_tokens
>   2. status must be "active" (not revoked)
>   3. expiresAt must be in the future
>   4. If maxUses is set, useCount must be less than maxUses
>
> On success returns TokenValidationResponse (200).
> On failure returns { valid: false, reason: string } (400/404/410).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId`, `token` |
| Source | `app/api/clubs/[clubId]/invites/[token]/route.ts` |

## `GET | POST` /api/clubs/{clubId}/members

> Complete API: Create member + List members (with unique ID check)
> Both methods require authentication and club-level scope validation.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `member.create`, `club.members`, `system.manage` |
| Access-matrix area | `members POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/[clubId]/members/route.ts` |

## `GET | PUT | DELETE` /api/clubs/{clubId}/members/{memberId}

> Requires sign-in, a member permission and access to the club on every method.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members PUT`, `members DELETE` |
| Path parameters | `clubId`, `memberId` |
| Audit log | No |
| Source | `app/api/clubs/[clubId]/members/[memberId]/route.ts` |

## `GET` /api/clubs/{clubId}/members/{memberId}/audit

> Requires sign-in, a member permission and access to the club.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Path parameters | `clubId`, `memberId` |
| Query parameters | `action`, `limit`, `skip` |
| Source | `app/api/clubs/[clubId]/members/[memberId]/audit/route.ts` |

## `GET | POST` /api/clubs/{clubId}/members/{memberId}/renew

> Requires sign-in, a member permission and access to the club.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members POST` |
| Path parameters | `clubId`, `memberId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/[clubId]/members/[memberId]/renew/route.ts` |

## `GET` /api/clubs/{clubId}/members/search

> Member search API (using club.id)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Path parameters | `clubId` |
| Query parameters | `q` |
| Source | `app/api/clubs/[clubId]/members/search/route.ts` |

## `POST` /api/clubs/{clubId}/register

> POST /api/clubs/[clubId]/register
>
> Public endpoint — completes a new member's self-registration via a tokenised
> invite link.  No session required; the invite token is the authentication
> and authorisation mechanism.
>
> Request body: SelfRegistrationBody (see types/inviteTokens.ts)
>
> Processing steps:
>   1. Re-validate the invite token (active, not expired, not exhausted)
>   2. Validate required fields (name, DOB, email, emergency contact, role)
>   3. Guard against duplicate email within the club
>   4. Generate a memberId (same atomic sequence as admin route)
>   5. Insert member document into `members`
>   6. Insert role request into `role_requests` (status: pending_payment | awaiting_approval)
>   7. Atomically increment token useCount
>   8. Fire-and-forget confirmation email to the registrant
>   9. Return RegistrationResult
>
> Returns 201 on success, 400/404/409/410/500 on failure.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/[clubId]/register/route.ts` |

## `POST` /api/clubs/{clubId}/registration-fees

> POST /api/clubs/{clubId}/registration-fees   public: the fees from the fee schedule for what a new member will do.
> Body { membershipRoleIds: string[], dateOfBirth: "YYYY-MM-DD", seasonYear?: "2027" }

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Audit log | No |
| Source | `app/api/clubs/[clubId]/registration-fees/route.ts` |

## `GET` /api/clubs/{clubId}/registration-lists

> GET /api/clubs/{clubId}/registration-lists   public: the club's drop-down options (only those switched on) for member forms.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Source | `app/api/clubs/[clubId]/registration-lists/route.ts` |

## `GET` /api/clubs/{clubId}/registration-options

> GET /api/clubs/{clubId}/registration-options   public: what a new member can join as, and the fees, with no invite link.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Source | `app/api/clubs/[clubId]/registration-options/route.ts` |

## `POST` /api/clubs/{clubId}/registration-photo

> POST /api/clubs/{clubId}/registration-photo   public: a new member's photo during sign-up (multipart "file").
> Only real JPEG, PNG or WebP images up to 5 MB. Saved with the other member photos (signed-in people only can view it).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `clubId` |
| Audit log | No |
| Source | `app/api/clubs/[clubId]/registration-photo/route.ts` |

## `GET` /api/clubs/{clubId}/registrations

> GET - List pending registrations
> app/api/clubs/[clubId]/registrations/[registrationId]/approve/route.ts
> POST - Approve registration
> app/api/clubs/[clubId]/registrations/[registrationId]/reject/route.ts
> POST - Reject registration

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Path parameters | `clubId` |
| Query parameters | `status`, `registrationType` |
| Body validated by | `ApproveRegistrationRequestSchema`, `RejectRegistrationRequestSchema` |
| Source | `app/api/clubs/[clubId]/registrations/route.ts` |

## `GET | POST` /api/clubs/{clubId}/teams

> GET - List all teams for a club
> POST - Create a new team

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams POST` |
| Scope check | club must be within the caller's reach |
| Path parameters | `clubId` |
| Query parameters | `ageCategory`, `season`, `status` |
| Body validated by | `CreateTeamRequestSchema`, `TeamSchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/[clubId]/teams/route.ts` |

## `GET | PUT | DELETE` /api/clubs/{clubId}/teams/{teamId}

> GET - Get team details
> PUT - Update team
> DELETE - Delete team

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PUT`, `teams DELETE` |
| Scope check | club must be within the caller's reach |
| Path parameters | `clubId`, `teamId` |
| Query parameters | `includeMembers` |
| Body validated by | `UpdateTeamRequestSchema` |
| Audit log | No |
| Source | `app/api/clubs/[clubId]/teams/[teamId]/route.ts` |

## `PUT` /api/clubs/{clubId}/teams/{teamId}/leadership

> PUT - Update team leadership (captain and vice captains)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PUT` |
| Path parameters | `clubId`, `teamId` |
| Body validated by | `UpdateLeadershipRequestSchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/[clubId]/teams/[teamId]/leadership/route.ts` |

## `POST` /api/clubs/{clubId}/teams/{teamId}/roster

> POST - Add member to team roster

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams POST` |
| Path parameters | `clubId`, `teamId` |
| Body validated by | `AddRosterMemberRequestSchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/[clubId]/teams/[teamId]/roster/route.ts` |

## `PUT | DELETE` /api/clubs/{clubId}/teams/{teamId}/roster/{memberId}

> PUT - Update roster member
> DELETE - Remove member from roster

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams PUT`, `teams DELETE` |
| Path parameters | `clubId`, `teamId`, `memberId` |
| Body validated by | `UpdateRosterMemberRequestSchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/clubs/[clubId]/teams/[teamId]/roster/[memberId]/route.ts` |

