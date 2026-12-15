# API: test / level

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/test-level

> Development-only endpoint for manually setting an association's level during
> local testing. Returns 404 in production so it cannot be discovered or used.
>
> Usage (dev only):
>   POST /api/test-level  { "associationId": "bha", "level": 3 }

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/test-level/route.ts` |

