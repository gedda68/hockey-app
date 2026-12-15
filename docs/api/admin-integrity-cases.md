# API: admin / integrity / cases

2 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/integrity-cases

> /api/admin/integrity-cases
>   GET   the cases you are on, as the role you hold on each (manager, investigator, panel, complainant, respondent),
>         each shown only as much as that role may see. ?people=name searches uninvolved people to appoint.
>   POST  a case manager records a concern on someone's behalf (phone, email, in person)

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Query parameters | `people` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/integrity-cases/route.ts` |

## `GET | POST` /api/admin/integrity-cases/{caseId}

> /api/admin/integrity-cases/[caseId]
>   GET   the case, as much of it as your role on it allows
>   POST  { action, ... } moves the case on. Each action says who may do it:
>     manager:      triage, flag, resolve_flag, notify_respondent, assign_investigator, convene_panel, escalate, close, note
>     investigator: submit_findings, note
>     panel chair:  propose_decision      another panel member: confirm_decision (four-eyes; creates any suspension)
> Everything is on the case's own timeline; the caller never needs to be an administrator beyond holding the role on this case.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Path parameters | `caseId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/integrity-cases/[caseId]/route.ts` |

