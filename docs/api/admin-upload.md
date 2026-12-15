# API: admin / upload

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/upload/document

> Upload any document type — PDFs, images, Word, Excel, CSV, etc.
> Stores files under /public/uploads/events/documents/ (or /images/ for images).
> Returns: { url, name, type, size, mimeType }

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/upload/document/route.ts` |

## `GET | POST` /api/admin/upload/image

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `association.edit`, `club.settings` |
| Scope check | association, club must be within the caller's reach |
| Query parameters | `category` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/upload/image/route.ts` |

