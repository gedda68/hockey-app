# API: league

17 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `DELETE` /api/league/groups/{groupId}

> DELETE /api/league/groups/[groupId] → leave a private group (the owner leaving closes it for everyone)

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId` |
| Audit log | No |
| Source | `app/api/league/groups/[groupId]/route.ts` |

## `POST` /api/league/groups/join

> POST /api/league/groups/join → { code } join a private group with its invite code (also joins its league)

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/groups/join/route.ts` |

## `GET` /api/league/leagues

> GET /api/league/leagues — the fantasy leagues that are open (switched on by an association), and which ones the signed-in fan has joined.

| | |
|---|---|
| Access | Public (no sign-in) |
| Source | `app/api/league/leagues/route.ts` |

## `GET` /api/league/leagues/{leagueId}

> GET /api/league/leagues/[leagueId] — the league's games to tip, with the signed-in fan's own tips and points. Scores finished games first.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Source | `app/api/league/leagues/[leagueId]/route.ts` |

## `GET` /api/league/leagues/{leagueId}/board

> GET /api/league/leagues/[leagueId]/board[?group=<groupId>] → leaderboard (nicknames and points only).
> A league board is public; a private group's board is for its members.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Query parameters | `group` |
| Source | `app/api/league/leagues/[leagueId]/board/route.ts` |

## `GET | POST` /api/league/leagues/{leagueId}/groups

> GET  /api/league/leagues/[leagueId]/groups → the signed-in fan's private groups in this league
> POST /api/league/leagues/[leagueId]/groups → { name } start a private group (the fan joins the league too); returns an invite code

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Audit log | No |
| Source | `app/api/league/leagues/[leagueId]/groups/route.ts` |

## `POST | DELETE` /api/league/leagues/{leagueId}/join

> POST   /api/league/leagues/[leagueId]/join → join this league (a fan can join as many as they like)
> DELETE /api/league/leagues/[leagueId]/join → leave it, and remove their tips in it

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Audit log | No |
| Source | `app/api/league/leagues/[leagueId]/join/route.ts` |

## `POST` /api/league/leagues/{leagueId}/report

> POST /api/league/leagues/[leagueId]/report → { nickname, reason: offensive|impersonation|other } report a nickname seen on this league's board

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Audit log | No |
| Source | `app/api/league/leagues/[leagueId]/report/route.ts` |

## `GET | PUT` /api/league/leagues/{leagueId}/squad

> Fantasy squad game (11 adult players who opted in, inside a salary cap).
>   GET → the player pool with salaries, the cap, and the signed-in fan's current squad
>   PUT { playerIds: [11 member ids] } → save a squad (the fan joins the league if they haven't); a round counts the squad as it stood when it began

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Audit log | No |
| Source | `app/api/league/leagues/[leagueId]/squad/route.ts` |

## `GET` /api/league/leagues/{leagueId}/squad-board

> GET /api/league/leagues/[leagueId]/squad-board → squad game leaderboard (nicknames and points only)

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Source | `app/api/league/leagues/[leagueId]/squad-board/route.ts` |

## `PUT` /api/league/leagues/{leagueId}/tips

> PUT /api/league/leagues/[leagueId]/tips { tips: [{ fixtureId, pick: "home"|"draw"|"away", homeScore?, awayScore? }] }
> Saves the signed-in fan's tips (up to 60 at once). A closed or unknown game is reported and skipped; the rest are saved.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `leagueId` |
| Audit log | No |
| Source | `app/api/league/leagues/[leagueId]/tips/route.ts` |

## `POST` /api/league/login

> POST /api/league/login { email, password } — signs a fan in. Five wrong passwords lock the account for 15 minutes.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/login/route.ts` |

## `POST` /api/league/logout

> POST /api/league/logout — signs the fan out.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/logout/route.ts` |

## `GET | DELETE` /api/league/me

> GET    /api/league/me → { fan: { nickname } | null }   who is signed in to the league (nothing else is ever returned)
> DELETE /api/league/me → deletes the signed-in fan's account and signs them out

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/me/route.ts` |

## `POST` /api/league/resend

> POST /api/league/resend { email } — sends a new confirmation link. The reply is always the same, whether or not there is an account.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/resend/route.ts` |

## `POST` /api/league/signup

> POST /api/league/signup { email, nickname, password, ageConfirmed } — join the fantasy league (anyone, worldwide).
> Creates a fan account (email + nickname + password, nothing else) and emails a link to confirm the address.
> An email that already has an account gets a note instead, and the reply is the same, so nobody can use this to
> find out who has an account. Rate-limited per address of the sender.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/signup/route.ts` |

## `POST` /api/league/verify

> POST /api/league/verify { token } — confirms the email address from the link and signs the fan in.

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | No |
| Source | `app/api/league/verify/route.ts` |

