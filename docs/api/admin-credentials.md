# API: admin / credentials

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/credentials

> POST /api/admin/credentials  (multipart: kind, levelKey | scheme, issuedOn, expiresOn?, memberId?, associationId?, files[])
> GET  /api/admin/credentials  ?memberId=&kind=&status=
>
> Coach accreditation, umpire level and safety requirements. Evidence is private (see lib/evidence/files);
> the association's verifying office confirms each credential. Clubs see the result but can't change it.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `training POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/credentials/route.ts` |

## `GET | PATCH` /api/admin/credentials/{id}

> PATCH /api/admin/credentials/[id]  { action: "verify" | "reject" | "withdraw", reason? }
> GET   /api/admin/credentials/[id]  full record (owner and verifying office only)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `training PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/credentials/[id]/route.ts` |

## `GET` /api/admin/credentials/{id}/evidence/{evidenceId}

> GET /api/admin/credentials/[id]/evidence/[evidenceId]
> The only way to read evidence. Allowed for the credential holder and for reviewers of that credential; every
> view by anyone else is recorded on the file and in the audit trail.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Path parameters | `id`, `evidenceId` |
| Source | `app/api/admin/credentials/[id]/evidence/[evidenceId]/route.ts` |

## `GET | PUT` /api/admin/credentials/course-map

> GET /api/admin/credentials/course-map?associationId=   how HockeyEd course names map to our kinds and levels
> PUT /api/admin/credentials/course-map  { associationId, maps: [{ courseName, kind, levelKey? | scheme?, ignore? }] }
> Whoever verifies a kind of credential may map courses of that kind. Mapping applies to the association's own imports.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `training PUT` |
| Query parameters | `associationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/credentials/course-map/route.ts` |

## `POST` /api/admin/credentials/import

> POST /api/admin/credentials/import  { csv, associationId?, confirm?: boolean }
> Reads a HockeyEd (eTrainU) accreditation report. Without `confirm` it only previews: who matched, which courses still need
> mapping, what would be added or renewed. With `confirm` it saves the new and renewed accreditations as verified.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `training POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/credentials/import/route.ts` |

