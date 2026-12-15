# API: admin / social

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/social/accounts

> Facebook Pages connected for a club or association.
>   GET  → the pages for the organisations you can act for (never the tokens)
>   POST { ownerLevel?, ownerId?, pageId, accessToken }  → connect a page (the token is checked with Facebook, then stored encrypted)
> Needs SOCIAL_TOKEN_KEY on the server. Same people as announcements.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/social/accounts/route.ts` |

## `DELETE` /api/admin/social/accounts/{id}

> DELETE /api/admin/social/accounts/{id} — disconnect a page (its token is discarded; queued posts to it are cancelled).

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms DELETE` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/social/accounts/[id]/route.ts` |

## `GET | POST` /api/admin/social/posts

> Posts to connected Facebook pages.
>   GET  → recent posts for the organisations you can act for, with their status
>   POST { ownerLevel?, ownerId?, accountIds[], text, link?, postAt?, source? }  → queue a post (goes out now, or at postAt)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/social/posts/route.ts` |

## `PATCH` /api/admin/social/posts/{id}

> PATCH /api/admin/social/posts/{id}  { action: "retry" | "withdraw" }
>   retry    → put a failed post back in the queue
>   withdraw → cancel a queued post, or take a published one down from the page

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `comms PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/social/posts/[id]/route.ts` |

## `GET` /api/admin/social/sources

> GET /api/admin/social/sources[?ownerLevel=&ownerId=]
> Things that can be turned into a public post: open nomination windows (a call for nominations — never the people
> nominated) and announcements that aren't aimed at particular teams or ages. Each comes with suggested post text.

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `ownerLevel`, `ownerId` |
| Source | `app/api/admin/social/sources/route.ts` |

