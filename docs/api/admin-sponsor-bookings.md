# API: admin / sponsor / bookings

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT | DELETE` /api/admin/sponsor-bookings

> GET/PUT/DELETE /api/admin/sponsor-bookings?scopeType=club|association&scopeId=
> Booked sponsor placements for the club or association the signed-in person runs: dates, where the sponsor appears,
> the shows agreed, and (on GET) how many have been delivered so far.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms GET`, `comms PUT`, `comms DELETE` |
| Query parameters | `format`, `bookingId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/sponsor-bookings/route.ts` |

