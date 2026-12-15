# API: admin / club / site

4 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | PUT` /api/admin/club-site

> GET  /api/admin/club-site?clubId=…  → header image, menu names, sponsors and every page (with content)
> PUT  /api/admin/club-site           → save header image, menu names and sponsors

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PUT` |
| Query parameters | `ownerType`, `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/club-site/route.ts` |

## `POST` /api/admin/club-site/pages

> POST /api/admin/club-site/pages → add a custom page (it gets its own menu item)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/club-site/pages/route.ts` |

## `PUT | DELETE` /api/admin/club-site/pages/{pageId}

> PUT    /api/admin/club-site/pages/[pageId] → edit a custom page, or write a built-in page (pageId "builtin-info" …)
> DELETE /api/admin/club-site/pages/[pageId] → remove a custom page (built-in pages are cleared instead)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PUT`, `comms DELETE` |
| Path parameters | `pageId` |
| Query parameters | `ownerType`, `clubId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/club-site/pages/[pageId]/route.ts` |

## `POST` /api/admin/club-site/pages/standard

> POST /api/admin/club-site/pages/standard → create the usual About pages (Board Members, Life Members, Policies …) as drafts
> under the hamburger menu, for the association to fill in and publish. Pages that already exist are left alone.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/club-site/pages/standard/route.ts` |

