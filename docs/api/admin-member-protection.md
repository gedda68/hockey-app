# API: admin / member / protection

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/admin/member-protection

> /api/admin/member-protection  (privacy reviewers: association and platform administrators)
>   GET   protections waiting for confirmation, and requests to switch off, with the reasons given
>   POST  { memberId, action: "confirm" | "approve_off" | "decline_off", note }
> Nobody reviews their own protection. Switching off needs a written reason from the reviewer.

| | |
|---|---|
| Access | Signed-in staff with the permission or area below |
| Access-matrix area | `incidents POST` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/admin/member-protection/route.ts` |

