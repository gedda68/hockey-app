# API: umpire

1 endpoint. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/umpire/respond

> GET  /api/umpire/respond?token=...&action=accept|decline  → shows a confirmation page. Changes nothing.
> POST /api/umpire/respond  (form: token, action)           → records the response.
>
> Token-based accept/decline for officials who are assigned via email link.
> This is intentionally unauthenticated (possession of the token is the auth).
> The link only ever opens a confirmation page: mail scanners and link previews fetch links with GET,
> and those must not accept or decline an assignment on the umpire's behalf.
>
> It updates both:
> - `umpire_assignments` (source of truth for token + audit)
> - `league_fixtures.umpires[slotIndex]` (existing read paths)

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `token`, `action` |
| Audit log | No |
| Source | `app/api/umpire/respond/route.ts` |

