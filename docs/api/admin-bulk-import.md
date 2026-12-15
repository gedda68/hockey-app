# API: admin / bulk / import

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/bulk-import/{entity}

> Unified bulk-import endpoint for all entity types.
> POST { rows: Record<string, string>[] } → { imported, updated, skipped, errors }

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `members POST` |
| Path parameters | `entity` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/bulk-import/[entity]/route.ts` |

