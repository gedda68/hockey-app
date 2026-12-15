# API: admin / onboarding

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/admin/onboarding

> /api/admin/onboarding
>   POST  create an association or club, its first administrator and its starting positions in one step.
>         Super-admins can create anything; an association's administrators can create clubs and sub-associations beneath it.
>         The new administrator's one-time password is returned once and never stored in clear or written to the audit log.
>         Selection policy and fees are inherited from the parent body, so nothing is copied.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `settings POST` |
| Scope check | association must be within the caller's reach |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/onboarding/route.ts` |

