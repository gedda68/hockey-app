# API: admin / suspensions

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/suspensions

> POST /api/admin/suspensions  { memberId, appliesTo: ["playing"|"officiating"|"coaching"], from, to?, reason, decisionRef? }
> GET  /api/admin/suspensions  ?memberId=&status=
>
> Imposed by the association's administrators. The reason is kept with the decision; clubs and selectors
> see only that the person is suspended, for what, and until when.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `incidents POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/suspensions/route.ts` |

## `PATCH` /api/admin/suspensions/{id}

> PATCH /api/admin/suspensions/[id]  { action: "lift" | "amend", reason, to? }
> Lifting or changing a suspension needs a written reason and is recorded as a step.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Permissions | `profile.view` |
| Access-matrix area | `incidents PATCH` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/suspensions/[id]/route.ts` |

