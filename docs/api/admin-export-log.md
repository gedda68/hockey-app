# API: admin / export / log

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/export-log

> GET /api/admin/export-log
>   ?range=3m|6m|12m|all  or  ?from=2026-01-01&to=2026-03-31          the days to look at (dates win; default last 3 months)
>   &person= &report= &type=csv|xlsx|pdf|json|ics|zip|other &level=counts|organisation|personal|sensitive|public &role= &text=
>   &associationId= &clubId= &limit=100 &before=<iso>                 narrowing and paging
>   &download=csv                                                      the filtered log as a spreadsheet (this download is itself logged)
> Who took which data out, and when. Platform administrators see everything, association administrators their association and
> its clubs, club administrators their club. The files themselves are never stored.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `system.manage`, `association.view`, `club.view` |
| Source | `app/api/admin/export-log/route.ts` |

