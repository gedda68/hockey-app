# API: registration

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `POST` /api/registration/calculate-fees

> Calculate all fees from association hierarchy and club

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/registration/calculate-fees/route.ts` |

## `POST` /api/registration/check-returning-player

> Check if returning player and get auto-fill data

| | |
|---|---|
| Access | Signed-in user |
| Audit log | No |
| Source | `app/api/registration/check-returning-player/route.ts` |

## `POST` /api/registration/eligibility

> POST /api/registration/eligibility
> Epic H2: returning vs transfer hints, registration / transfer windows, insurance & clearance flags.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/registration/eligibility/route.ts` |

## `POST` /api/registration/generate-summary

> Generate complete registration summary for review

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/registration/generate-summary/route.ts` |

## `POST` /api/registration/submit

> Complete registration submission - creates member, associations, club, and payment

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/registration/submit/route.ts` |

