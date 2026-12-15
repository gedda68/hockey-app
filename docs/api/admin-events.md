# API: admin / events

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/events

> Admin API — list all events (with scope filtering) and create new events.
>
> GET query params:
>   associationId  → events owned by / referencing this association
>   clubId         → events owned by / referencing this club
>   teamId         → events referencing this team
>   category       → filter by EventCategory
>   status         → filter by EventStatus
>   search         → case-insensitive name search
>   deleted        → "true" to include soft-deleted events
>   from / to      → ISO date range on startDate
>   limit          → max results (default 200)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Query parameters | `associationId`, `clubId`, `teamId`, `category`, `status`, `search`, `deleted`, `from`, `to`, `limit` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/events/route.ts` |

## `GET | PUT | DELETE` /api/admin/events/{id}

> Admin API - GET one event, PUT update event, DELETE event

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PUT`, `comms DELETE` |
| Path parameters | `id` |
| Query parameters | `hard` |
| Audit log | No |
| Source | `app/api/admin/events/[id]/route.ts` |

