# API: players

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/players/lookup

> Public endpoint — find a player by first name + last name + date of birth.
> Returns only the fields needed for a public nomination flow (no sensitive admin data).

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `firstName`, `lastName`, `dob`, `memberId` |
| Source | `app/api/players/lookup/route.ts` |

## `GET` /api/players/nominations

> Public endpoint — identity-gated.
> Access either via name+DOB (anonymous) or memberId (session-authenticated via /api/auth/me).
> Returns all rep nominations for the matched player, enriched with tournament details.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `firstName`, `lastName`, `dob`, `memberId` |
| Source | `app/api/players/nominations/route.ts` |

