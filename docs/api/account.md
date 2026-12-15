# API: account

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST | DELETE` /api/account/two-step

> /api/account/two-step — set up, check and turn off two-step verification for the signed-in login.
>   GET                                   status
>   POST { action: "begin-app" }          new authenticator secret + QR code (not active until confirmed)
>   POST { action: "begin-email" }        email a code to the login's address
>   POST { action: "confirm", code }      turn it on; returns ten backup codes, shown once
>   POST { action: "new-backup-codes", password }
>   DELETE { password }                   turn it off (not for logins that must have it)

| | |
|---|---|
| Access | Signed-in user |
| Audit log | No |
| Source | `app/api/account/two-step/route.ts` |

