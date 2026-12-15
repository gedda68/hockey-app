# API: admin / disciplinary

3 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/disciplinary

> GET  /api/admin/disciplinary   the register for this club or association (every read is logged)
> POST /api/admin/disciplinary   { memberId, findingDate, constitutionClause, reason, decisionBy, appeal?, memberNotifiedDate?, roleKey? }
> Restricted to the President, Secretary and Member Protection Officer. A record makes the member permanently ineligible for any position.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/disciplinary/route.ts` |

## `POST` /api/admin/disciplinary/{id}/disclose

> POST /api/admin/disciplinary/[id]/disclose
>   { requesterType: "governing-body" | "authority" | "other-club", requester, organisation, purpose, released, approvedBy?: [memberId, memberId] }
> Logs a release of a record: date, requester, purpose, what was released and who approved it. Nothing is released verbally.
> A sporting body or an authority needs a written request; another club needs a written request naming the person and
> the purpose, approved by two executive officers. President and Secretary only.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/disciplinary/[id]/disclose/route.ts` |

## `GET` /api/admin/disciplinary/disclosures

> GET /api/admin/disciplinary/disclosures — the log of every release of a record. President and Secretary only.

| | |
|---|---|
| Access | Public (no sign-in) |
| Source | `app/api/admin/disciplinary/disclosures/route.ts` |

