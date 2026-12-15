# API: admin / vacancies

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/vacancies

> GET  /api/admin/vacancies    open and recent vacancies for this club or association
> POST /api/admin/vacancies    { memberId, roleKey, reasonCode, note?, vacatedOn, disciplinary?: {...register fields} }
> Records a vacancy with a date and reason code, ends the person's role, closes their term in the position history, and
> leaves the position open to be filled at a special meeting. A disciplinary vacancy also writes the Disciplinary
> Register record (President, Secretary or Member Protection Officer only); the public reason never mentions why.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `volunteers POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/vacancies/route.ts` |

