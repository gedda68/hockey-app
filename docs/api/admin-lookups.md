# API: admin / lookups

5 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET` /api/admin/lookups/association-hierarchy

> Read-only associations + clubs for the member Membership step cascade.
> Any signed-in admin may read it; managing associations stays under /api/admin/associations.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/admin/lookups/association-hierarchy/route.ts` |

## `GET` /api/admin/lookups/blue-card-approvers

> Active members who hold the Admin role (role-admin): the people who can approve a blue card.
> Any signed-in admin may read it. Returns names, member ids and club only.

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `clubId` |
| Source | `app/api/admin/lookups/blue-card-approvers/route.ts` |

## `GET` /api/admin/lookups/health-providers

> Read-only private health insurance providers for the Medical step, from the list store (the club's own list, else the platform's).

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/admin/lookups/health-providers/route.ts` |

## `GET` /api/admin/lookups/membership-options

> Read-only membership types and roles for the member Membership step, from the list store (the club's own
> lists, else the platform's). Any signed-in admin may read it; they are managed under Configuration → Lists.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/admin/lookups/membership-options/route.ts` |

## `GET` /api/admin/lookups/relationship-types

> Read-only list of relationship types for forms (member edit, emergency contacts), from the list store
> (the club's own list, else the platform's). Managed under Configuration → Lists.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/admin/lookups/relationship-types/route.ts` |

