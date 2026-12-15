# API: nominations

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/nominations/my

> GET /api/nominations/my
>
> Returns all nominations for the currently logged-in user (by userId or memberId).
> Joins the nomination window record for context.
>
> Optional query params:
>   windowId — filter to a specific window
>   season   — filter by season year

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `windowId`, `season` |
| Source | `app/api/nominations/my/route.ts` |

## `GET` /api/nominations/windows

> GET /api/nominations/windows
>
> Public endpoint — lists nomination windows that are currently open (status = "open").
> Optionally filtered by category or scopeId.
>
> Query params:
>   category  — rep-team | grade-pref | club-position | assoc-position
>   scopeId   — club or association ID to filter by
>   season    — e.g. "2026"

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `category`, `scopeId`, `season` |
| Source | `app/api/nominations/windows/route.ts` |

