# API: admin / announcements

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/announcements

> Announcements written by admins, delivered through the notification engine to the audience.
>   GET  → announcements this person may manage (their club / association; everything for a super-admin)
>   POST { level: "global"|"association"|"club", scopeId?, title, body, link?, publishAt?, expiresAt? }
> Who may write: Communications (matrix) at edit level where it applies, otherwise by login role
> (super-admin → everyone; association-admin → their association and its clubs; club-admin/committee → their club).
> Collection: announcements.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/announcements/route.ts` |

## `PATCH | DELETE` /api/admin/announcements/{id}

> PATCH  /api/admin/announcements/{id}  { status: "withdrawn" | "published" }   withdraw (or restore) one
> DELETE /api/admin/announcements/{id}
> Only people who may write to that announcement's audience can change it.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PATCH`, `comms DELETE` |
| Path parameters | `id` |
| Audit log | No |
| Source | `app/api/admin/announcements/[id]/route.ts` |

## `GET` /api/admin/announcements/{id}/deliveries

> GET /api/admin/announcements/{id}/deliveries
> How an announcement was delivered: people reached per channel, and who it failed for (with the reason).
> Only for people who may manage that announcement.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Source | `app/api/admin/announcements/[id]/deliveries/route.ts` |

## `POST` /api/admin/announcements/{id}/deliveries/resend

> POST /api/admin/announcements/{id}/deliveries/resend
> Tries this announcement's failed deliveries again (up to 200 per call). Only for people who manage the announcement.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/announcements/[id]/deliveries/resend/route.ts` |

## `POST` /api/admin/announcements/preview

> POST /api/admin/announcements/preview   { level, scopeId?, targeting? }
> How many people that announcement would reach, and on which channels. Same permissions as writing it.
> Counts are for up to the first 5000 people in the audience (`capped` says when that limit applied).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/announcements/preview/route.ts` |

