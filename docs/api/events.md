# API: events

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/events

> Public API — active, non-expired events with filtering.
> When filtering by clubId, also includes association-level "global" events
> so club & team calendars surface association-wide announcements automatically.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `category`, `scope`, `orgType`, `orgId`, `clubId`, `teamId`, `associationId`, `from`, `to`, `tags`, `limit`, `upcoming` |
| Source | `app/api/events/route.ts` |

## `GET` /api/events/{id}

> Public single-event API.
> Supports lookup by: UUID (id field), MongoDB ObjectId, or URL slug.
>
> Visibility rules:
>   public       → anyone can fetch
>   members-only → requires a valid session (any authenticated user)
>   private      → requires an admin/staff role

| | |
|---|---|
| Access | Signed-in user |
| Path parameters | `id` |
| Source | `app/api/events/[id]/route.ts` |

