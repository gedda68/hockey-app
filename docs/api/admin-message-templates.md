# API: admin / message / templates

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | DELETE` /api/admin/message-templates

> GET/POST/DELETE /api/admin/message-templates?level=club|association&scopeId=
> Ready-made announcement wording. GET returns the club's or association's own templates plus the starters; POST saves
> one; DELETE ?id= removes one of your own. Same permissions as writing announcements to that audience.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms GET`, `comms POST`, `comms DELETE` |
| Query parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/message-templates/route.ts` |

