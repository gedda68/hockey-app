# API: admin / squad / pools

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/squad-pools

> /api/admin/squad-pools
>   GET ?scopeType=association|club&scopeId=…            the squads for that association or club
>   GET ?scopeType=…&scopeId=…&find=text                 members to add (name or member number), with whether they are financial
>   POST { scopeType, scopeId, name, purpose, season, ageGroup?, gender?, tournamentId?, maxSize? }   start a squad

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams GET`, `teams POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/squad-pools/route.ts` |

## `GET | PATCH` /api/admin/squad-pools/{id}

> /api/admin/squad-pools/[id]
>   GET    the squad
>   PATCH  { action: "add" | "keeper" | "cut" | "confirm" | "stage" | "pick" | "close", … }
>     add      { memberIds }                       add people to the current stage (members of the scope, financial, eligible)
>     keeper   { memberId, keeper }                mark a goalkeeper
>     cut      { memberIds }                       take people out of the current stage
>     confirm  {}                                  lock the stage and tell the players
>     stage    { name, kind: "cut"|"final", maxSize? }   start the next trial round, or the final squad
>     stage-members { memberIds }                 who stays in the current stage (what dragging between "still in" and "cut" saves)
>     week     { weekOf, teams: [{teamName, teamId?, memberIds, reserveIds}], name, maxTeam?, maxReserves? }   the whole week's teams (a draft, or named and the players t

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `teams GET`, `teams PATCH` |
| Path parameters | `id` |
| Query parameters | `week` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/squad-pools/[id]/route.ts` |

