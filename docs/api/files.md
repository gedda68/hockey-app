# API: files

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/files/{path}

> GET /api/files/<path> — serves private files (member photos and documents).
> Signed-in people can open them. Signed-out visitors can only open a photo its member has agreed to show publicly
> (photo consent given and not a protected member); anything else is refused. Nothing here is listed or guessable.

| | |
|---|---|
| Access | Signed-in user |
| Path parameters | `path` |
| Source | `app/api/files/[...path]/route.ts` |

