# API: admin / officiating / requirements

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/officiating-requirements/{associationId}

> GET /api/admin/officiating-requirements/[associationId]
> PUT /api/admin/officiating-requirements/[associationId]  { rules: [{ seasonCompetitionId?, matchLevel?, umpireGroup?, minLevelKey }] }
> The minimum umpire level for a slot, by division and match type (e.g. finals need a higher level). The most
> specific rule wins. Levels are from the association's umpire ladder.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `competitions PUT` |
| Path parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/officiating-requirements/[associationId]/route.ts` |

