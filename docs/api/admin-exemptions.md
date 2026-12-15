# API: admin / exemptions

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/exemptions

> POST /api/admin/exemptions  (multipart: reason, statement, from, to, memberId?, windowId?, files[])
> GET  /api/admin/exemptions  ?view=effects&windowId=&seasonYear=&memberId=
>
> Evidence is private: stored in the database (never the public uploads folder), returned only through
> /[id]/evidence/[evidenceId], which logs every view.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `members POST` |
| Query parameters | `view` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/exemptions/route.ts` |

## `GET | PATCH` /api/admin/exemptions/{id}

> PATCH /api/admin/exemptions/[id]  { action, reason? }
>   approve | decline | second-accept | second-decline   (reviewers; decline needs a written reason)
>   withdraw | appeal                                    (the person who asked)
>   uphold-appeal | dismiss-appeal                       (a reviewer who did not decline it)
> GET   /api/admin/exemptions/[id]  full request (requester and reviewers only)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `members PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/exemptions/[id]/route.ts` |

## `GET` /api/admin/exemptions/{id}/evidence/{evidenceId}

> GET /api/admin/exemptions/[id]/evidence/[evidenceId]
> The only way to read evidence. Allowed for the person who asked and for reviewers of that request; every
> view by anyone else is recorded on the file and in the audit trail.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Path parameters | `id`, `evidenceId` |
| Source | `app/api/admin/exemptions/[id]/evidence/[evidenceId]/route.ts` |

