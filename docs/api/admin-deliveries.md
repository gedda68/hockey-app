# API: admin / deliveries

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/deliveries

> GET /api/admin/deliveries[?clubId=&days=30&category=&channel=]
> Club-wide delivery log across every notification type: counts by category and channel, and the people it failed for
> (latest attempt per person, channel and notification). Covers notifications tied to the club; association-wide and
> national announcements are checked from the announcement itself.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Query parameters | `clubId`, `days`, `category`, `channel` |
| Source | `app/api/admin/deliveries/route.ts` |

## `POST` /api/admin/deliveries/resend

> POST /api/admin/deliveries/resend   { dedupeKey?, category?, channel?, clubId? }
> Tries the club's failed deliveries again (up to 200 per call). People who have since switched the channel off,
> or who still have no address on file, are skipped. Needs the same access as the delivery log.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/deliveries/resend/route.ts` |

