# API: admin / role / holders

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PATCH` /api/admin/role-holders

> Role holders for the organisation the person is working in.
>   GET   ?q=name &roleKey= &state=      → everyone holding a matrix role here (needs Users & Roles read)
>   PATCH { memberId, roleKey, action: "end" | "update", patch? }
>           "end"    — stop the role (kept on record as ended)
>           "update" — change teams / age groups / squads / matches, season or end date
> Who may change which role follows the appointment rules (same authority, never above your own level, not your own roles).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `roles PATCH` |
| Query parameters | `q`, `roleKey`, `state` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/role-holders/route.ts` |

