# API: admin / credential / ladders

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/credential-ladders/{associationId}

> GET /api/admin/credential-ladders/[associationId]?kind=coach|umpire   the ordered levels (default ladder if none set)
> PUT /api/admin/credential-ladders/[associationId]  { kind, levels: [{ key, label }] }   association administrators
> Order in the list is the order of the ladder: first is lowest.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `training PUT` |
| Path parameters | `associationId` |
| Query parameters | `kind` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/credential-ladders/[associationId]/route.ts` |

