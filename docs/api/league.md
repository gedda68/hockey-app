# API: league

6 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/league/login

> POST /api/league/login { email, password } — signs a fan in. Five wrong passwords lock the account for 15 minutes.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/login/route.ts` |

## `POST` /api/league/logout

> POST /api/league/logout — signs the fan out.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/logout/route.ts` |

## `GET | DELETE` /api/league/me

> GET    /api/league/me → { fan: { nickname } | null }   who is signed in to the league (nothing else is ever returned)
> DELETE /api/league/me → deletes the signed-in fan's account and signs them out

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/me/route.ts` |

## `POST` /api/league/resend

> POST /api/league/resend { email } — sends a new confirmation link. The reply is always the same, whether or not there is an account.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/resend/route.ts` |

## `POST` /api/league/signup

> POST /api/league/signup { email, nickname, password, ageConfirmed } — join the fantasy league (anyone, worldwide).
> Creates a fan account (email + nickname + password, nothing else) and emails a link to confirm the address.
> An email that already has an account gets a note instead, and the reply is the same, so nobody can use this to
> find out who has an account. Rate-limited per address of the sender.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/signup/route.ts` |

## `POST` /api/league/verify

> POST /api/league/verify { token } — confirms the email address from the link and signs the fan in.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/verify/route.ts` |

