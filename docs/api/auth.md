# API: auth

16 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/auth/admin-editing-scope

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `clubKey`, `associationId` |
| Source | `app/api/auth/admin-editing-scope/route.ts` |

## `POST` /api/auth/change-password

> Handles password change for both members and users collection accounts.
> Forced change: deletes session so user must log in fresh with new password.
> Voluntary change: refreshes session in place.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | No |
| Source | `app/api/auth/change-password/route.ts` |

## `GET` /api/auth/consume-session

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `token`, `next` |
| Source | `app/api/auth/consume-session/route.ts` |

## `POST` /api/auth/forgot-password

> POST /api/auth/forgot-password
>
> Accepts an email address and, for every login that uses it, emails a single-use reset link that lasts
> 30 minutes (stored hashed; see lib/auth/passwordReset.ts). A family that shares one address gets one email
> per login, each naming its username.
>
> Always replies the same way, whether or not the address belongs to a login, so it can't be used to find
> out who has an account. A second request for the same login within a minute sends nothing new.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/auth/forgot-password/route.ts` |

## `POST` /api/auth/forgot-username

> POST /api/auth/forgot-username
> Emails the usernames that use an address. Always the same reply, so it can't reveal who has a login.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/auth/forgot-username/route.ts` |

## `GET` /api/auth/idle-settings

> GET: how long a signed-in person may be idle before being signed out (minutes). Public: the page needs it
> before it knows anything else.

| | |
|---|---|
| Access | Public (no sign-in) |
| Source | `app/api/auth/idle-settings/route.ts` |

## `POST` /api/auth/login

> Login endpoint — checks users collection first, then members.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/auth/login/route.ts` |

## `GET | POST` /api/auth/logout

> Logout endpoint. Replies with where to send the person next: always the top-level site.
>
> The session cookie is host-only, so signing out on a club/association host leaves the top-level site's own
> cookie (from the sign-in there) alive, and the public header would still say "Logout". When the request comes
> from a tenant host, the person is therefore sent through this route's GET on the top-level site, which clears
> that cookie too and then lands on the destination.

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `reason`, `next`, `to` |
| Audit log | No |
| Source | `app/api/auth/logout/route.ts` |

## `GET | PATCH` /api/auth/me

> GET: current session as a user object for the client.
> PATCH: update own staff account name, email, phone (session cookie refreshed).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.edit` |
| Body validated by | `PatchMeSchema` |
| Audit log | No |
| Source | `app/api/auth/me/route.ts` |

## `GET | POST` /api/auth/reset-password

> POST /api/auth/reset-password   Body: { token, password, confirmPassword }
> GET  /api/auth/reset-password?token=...   checks a link without using it
>
> The link is single-use and expires after 30 minutes. Setting the password signs the login out everywhere
> (its session version is raised), clears any lock, and emails the person a notice.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `token` |
| Audit log | No |
| Source | `app/api/auth/reset-password/route.ts` |

## `GET` /api/auth/session

> Get current session

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/auth/session/route.ts` |

## `GET` /api/auth/sign-in-notice

> GET /api/auth/sign-in-notice — when this login last signed in before now, and a warning if the current
> sign-in is from a device or country it hasn't used before. Shown once per sign-in by the page.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/auth/sign-in-notice/route.ts` |

## `GET` /api/auth/sso

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `callbackUrl` |
| Source | `app/api/auth/sso/route.ts` |

## `GET` /api/auth/sso/callback

| | |
|---|---|
| Access | Shared secret or signed request (own check) |
| Query parameters | `error`, `error_description`, `code`, `state` |
| Source | `app/api/auth/sso/callback/route.ts` |

## `POST` /api/auth/switch-persona

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | No |
| Source | `app/api/auth/switch-persona/route.ts` |

## `POST` /api/auth/two-step

> POST /api/auth/two-step — the second step of signing in.
>   { challenge, code }            check an authenticator / emailed / backup code and sign in
>   { challenge, resend: true }    email a new code (logins that use the email method)
> The challenge comes from the password step and lasts five minutes. Wrong codes count towards the same lock as wrong passwords.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/auth/two-step/route.ts` |

