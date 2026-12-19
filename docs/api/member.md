# API: member

90 endpoints. Generated from the route files by `npm run docs:api`; don't edit by hand. See [the overview](README.md) for how access and errors work.

## `GET | POST` /api/member/awards

> GET  /api/member/awards   → my club's season awards: nominations open (with mine so far) and announced winners
> POST /api/member/awards   { action: "nominate", programId, categoryId, nomineeId, reason } | { action: "withdraw", nominationId }

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/awards/route.ts` |

## `GET` /api/member/awards/members

> GET /api/member/awards/members?q=jo  → members of my club whose name matches (for choosing a nominee).

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `q` |
| Source | `app/api/member/awards/members/route.ts` |

## `GET | POST` /api/member/calendar

> GET  /api/member/calendar   → me and my children, each with their calendar link if one exists
> POST /api/member/calendar   { action: "create" | "replace" | "stop" | "choose", subjectId, includes? }

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/calendar/route.ts` |

## `GET` /api/member/celebrations

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/celebrations/route.ts` |

## `GET` /api/member/chat/contacts

> GET /api/member/chat/contacts?q= — people I can message or add to a group (already share a chat with me, 16 or over).

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `q` |
| Source | `app/api/member/chat/contacts/route.ts` |

## `GET` /api/member/chat/count

> GET /api/member/chat/count — my unread chat messages (muted chats not counted). The menu asks every 45 seconds.

| | |
|---|---|
| Access | Public (no sign-in) |
| Source | `app/api/member/chat/count/route.ts` |

## `GET | POST` /api/member/chat/groups

> GET  /api/member/chat/groups — the chats I'm in (team, club, my own groups, private), unread counts, latest message, and invitations.
> POST /api/member/chat/groups — { kind:"group", name, memberIds } starts a group and invites people;
>                                { kind:"direct", memberId } opens a private chat (both people 16 or over, and who share a chat already).

| | |
|---|---|
| Access | Public (no sign-in) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/groups/route.ts` |

## `PATCH` /api/member/chat/groups/{groupId}

> PATCH /api/member/chat/groups/[groupId]
>   { muted }                    — switch this chat's badge and alerts off or on for me
>   { respond: "accept"|"decline" } — answer an invitation to join
>   { name }                     — rename (administrators; not for private chats)

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/groups/[groupId]/route.ts` |

## `POST` /api/member/chat/groups/{groupId}/attachments

> POST /api/member/chat/groups/[groupId]/attachments — multipart `file`: a picture to send in this chat.
> The picture is checked by its bytes (JPEG, PNG, WebP or GIF, up to 3 MB), encrypted, and stored. It is sent by then
> posting a message with { imageId }. Pictures are only readable by people in the chat.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/groups/[groupId]/attachments/route.ts` |

## `GET` /api/member/chat/groups/{groupId}/attachments/{attachmentId}

> GET /api/member/chat/groups/[groupId]/attachments/[attachmentId] — a picture from a chat I'm in, decrypted for me.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId`, `attachmentId` |
| Source | `app/api/member/chat/groups/[groupId]/attachments/[attachmentId]/route.ts` |

## `GET | POST` /api/member/chat/groups/{groupId}/members

> GET  /api/member/chat/groups/[groupId]/members — who is in the chat (and who is invited), with who is an administrator.
> POST /api/member/chat/groups/[groupId]/members — { memberIds } invite people (administrators only). They join when they accept.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/groups/[groupId]/members/route.ts` |

## `PATCH | DELETE` /api/member/chat/groups/{groupId}/members/{memberId}

> PATCH  .../members/[memberId] — { role: "moderator" | "member" } make someone an administrator, or step them down (administrators only).
> DELETE .../members/[memberId] — remove someone (administrators), or leave the chat yourself (use your own id).
> A chat always keeps at least one administrator.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId`, `memberId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/groups/[groupId]/members/[memberId]/route.ts` |

## `GET | POST` /api/member/chat/groups/{groupId}/messages

> GET  /api/member/chat/groups/[groupId]/messages — the latest messages in a chat I'm in (decrypted for me); marks it read.
> POST /api/member/chat/groups/[groupId]/messages — send { text?, stickerId?, replyTo? }.
>
> Messages are stored encrypted (see lib/chat/crypto.ts) and are never written as plain text: with no key set, sending is refused.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/groups/[groupId]/messages/route.ts` |

## `PATCH` /api/member/chat/groups/{groupId}/messages/{messageId}

> PATCH /api/member/chat/groups/[groupId]/messages/[messageId]
>   { action: "react", emoji }   — add or remove my reaction
>   { action: "delete" }         — remove a message (mine, or any in a chat I moderate); its text is wiped
>   { action: "report", reason } — tell the coaches and administrators about a message

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `groupId`, `messageId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/groups/[groupId]/messages/[messageId]/route.ts` |

## `GET` /api/member/chat/reports

> GET /api/member/chat/reports — open reports about chat messages that I can review (decrypted for me).

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/chat/reports/route.ts` |

## `PATCH` /api/member/chat/reports/{reportId}

> PATCH /api/member/chat/reports/[reportId]
>   { action: "dismiss" }        — nothing to act on
>   { action: "remove" }         — take the message down (its picture too)
>   { action: "remove-person" }  — take the message down and remove the sender from the chat
> The reported message is kept (encrypted) with the report as a record.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `reportId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/chat/reports/[reportId]/route.ts` |

## `GET` /api/member/club-options

> GET /api/member/club-options?q=cam
> Club type-ahead for signed-in members (used when adding a related person from another club).
> Public-directory fields only: id, name, city. Requires at least 2 characters.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `q` |
| Source | `app/api/member/club-options/route.ts` |

## `GET | POST` /api/member/club-positions

> GET  /api/member/club-positions   — open club position windows at the member's club, with eligibility
> POST /api/member/club-positions   { windowId, statement? } — self-nominate for one
> Positions: coaching, assistant coaching, admin, committee, management, umpiring.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/club-positions/route.ts` |

## `GET` /api/member/coming-up

> GET /api/member/coming-up
> The signed-in member's next two weeks: matches they play, coach or manage, last week's results, umpiring appointments, training,
> meetings called for their club or association, events, nomination deadlines, and unread notifications. Scoped to the session, plus the matches of the signed-in
> member's own children (parent or guardian), labelled with the child's first name. Nothing for anyone else.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/coming-up/route.ts` |

## `GET | POST` /api/member/draft

> /api/member/draft
>   GET   the draft for you and your children: the window, your entry and rank (never other players'), any contract
>   POST  { action: "enter" | "withdraw" | "decline" | "hardship", memberId?, reason? }
> New players enter themselves (under-18s are entered by a parent or guardian). Families, established players and
> contracted players don't go through the draft.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/draft/route.ts` |

## `GET` /api/member/family-account

> GET /api/member/family-account
> Me and the people I'm a recorded parent/guardian of, in one view: clubs, teams, what is owing, the next match and what
> is waiting for me. Only people I am recorded as a guardian of are included.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/family-account/route.ts` |

## `GET | PUT` /api/member/fan-preferences

> GET/PUT /api/member/fan-preferences
> B3 — follow teams, favourite clubs, notification toggles, push subscription storage (via dedicated push routes).

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/fan-preferences/route.ts` |

## `GET | PUT` /api/member/fantasy-player

> /api/member/fantasy-player
>   GET  your setting, and whether you can use it (adults only)
>   PUT  { listed: boolean } choose whether you can be picked in fantasy league squads

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/fantasy-player/route.ts` |

## `GET | POST` /api/member/fee-plans

> GET  /api/member/fee-plans   → my payment plan (or request), and whether I can ask for one
> POST /api/member/fee-plans   { count, frequency, note? } → ask the club for a payment plan over what I (and my children) owe

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/fee-plans/route.ts` |

## `GET | POST | PATCH | DELETE` /api/member/follows

> GET    /api/member/follows                      — what I follow, each with a count of unread live alerts
> GET    /api/member/follows?kind=&targetId=      — am I following this one?
> POST   /api/member/follows                      — follow something { kind, targetId, goals?, results? }
> PATCH  /api/member/follows                      — change what I hear { kind, targetId, goals?, results? }
>                                                   or mark alerts seen { action: "seen", kind?, targetId? }
> DELETE /api/member/follows?kind=&targetId=      — stop following
>
> Private to the signed-in member. Children and protected people can't be followed.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `kind`, `targetId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/follows/route.ts` |

## `GET` /api/member/follows/count

> GET /api/member/follows/count — how many unread live updates the signed-in member has for things they follow.
> Small and cheap: the menu asks for it every 45 seconds.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/follows/count/route.ts` |

## `GET | POST | PATCH` /api/member/guardian-consents

> /api/member/guardian-consents
>   GET   ?childId=  consents recorded for a child you are guardian of, with what is currently agreed
>   POST  give consent for a child (a parent, guardian or carer linked to the child)
>   PATCH withdraw (all, or some purposes)

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `childId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/guardian-consents/route.ts` |

## `GET | PUT` /api/member/guest-settings

> GET → { onRegister, guestAvailable, associations }
> PUT { guestAvailable: boolean } → whether other associations may offer me matches as a guest official.
> Applies to every association whose official register I am on.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/guest-settings/route.ts` |

## `GET | PUT` /api/member/match-reports

> GET /api/member/match-reports?fixtureId=   the signed-in umpire's matches with the state of their report (or one match's saved report)
> PUT /api/member/match-reports              save a draft or hand in the report for a match the member umpired

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `fixtureId` |
| Body validated by | `MatchReportBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/match-reports/route.ts` |

## `GET | POST` /api/member/match-votes

> GET  /api/member/match-votes   → votes I can cast, recent results for my teams, and each team's season leaderboard
> POST /api/member/match-votes   { roundId, ballot: { first, second?, third? } }

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/match-votes/route.ts` |

## `GET` /api/member/meetings

> GET /api/member/meetings
> AGMs and special meetings called for the member's club (and its association): when and where, the positions up for
> election, whether nominations are open, the member's own reply, and links for nominating, replying and the calendar.
> Drives the club-wide pop-up and the My meetings page. Candidate names appear once the Returning Officer publishes them.

| | |
|---|---|
| Access | Public (no sign-in) |
| Query parameters | `all` |
| Source | `app/api/member/meetings/route.ts` |

## `GET` /api/member/meetings/{id}/ics

> GET /api/member/meetings/[id]/ics — a calendar entry for the meeting (Apple, Outlook, and Google import).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Source | `app/api/member/meetings/[id]/ics/route.ts` |

## `GET | POST | PATCH` /api/member/meetings/{id}/nominations

> GET   /api/member/meetings/[id]/nominations              → nominations I'm part of (as nominee, nominator or seconder)
> POST  /api/member/meetings/[id]/nominations              { positionId, nomineeId, seconderId } — I nominate someone (I'm the nominator)
> PATCH /api/member/meetings/[id]/nominations              { nominationId, action: "consent" | "decline" | "second" | "withdraw" }
>   consent / decline — the nominee's written consent;  second — the seconder confirms;  withdraw — the nominator or nominee withdraws
> Eligibility isn't shown to members until the Returning Officer has run the check; then only "Not eligible", never why.

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/meetings/[id]/nominations/route.ts` |

## `POST` /api/member/meetings/{id}/rsvp

> POST /api/member/meetings/[id]/rsvp  { response: "attending" | "apologies" } — accept the meeting (or send apologies).

| | |
|---|---|
| Access | Public (no sign-in) |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/meetings/[id]/rsvp/route.ts` |

## `GET` /api/member/meetings/people

> GET /api/member/meetings/people?q=smi[&meetingId=MTG-1]
> Type-ahead over the member records of the meeting's club (all clubs of an association for association meetings):
> name or member number. Managers search their own organisation; members search the club they belong to.
> Returns id, name and membership status only. The nominee's own eligibility is still checked when the nomination is saved.

| | |
|---|---|
| Access | Signed-in user |
| Query parameters | `q`, `meetingId` |
| Source | `app/api/member/meetings/people/route.ts` |

## `GET` /api/member/membership-card

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `seasonYear`, `role`, `memberId` |
| Source | `app/api/member/membership-card/route.ts` |

## `GET | PUT` /api/member/mentor-reports

> Umpire mentor reports, for the signed-in member.
> GET ?view=received            the handed-in mentor reports about me as an umpire
> GET ?view=matches             (mentors) recent matches in my associations, with who I've assessed
> GET ?fixtureId=               (mentors) one match: its umpires and any report I've started on each
> PUT                           (mentors) save a draft or hand in a report on one umpire of a match

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `view`, `fixtureId` |
| Body validated by | `MentorReportBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/mentor-reports/route.ts` |

## `GET` /api/member/my-appointments

> GET /api/member/my-appointments
> The roles I hold (current and past) and every invitation sent to me. Scoped to the signed-in member.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-appointments/route.ts` |

## `GET | POST | DELETE` /api/member/my-availability

> GET    /api/member/my-availability          → my entries that haven't finished yet
> POST   { kind, from, to, note? }            → add one
> DELETE ?id=<availabilityId>                  → remove one of mine
> Collection: member_availability. Always scoped to the signed-in member.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-availability/route.ts` |

## `GET` /api/member/my-checks

> GET /api/member/my-checks
> Things the signed-in person should sort out themselves: blue card missing or running out, and membership not paid for the season.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-checks/route.ts` |

## `GET` /api/member/my-children

> GET /api/member/my-children
> People I'm a recorded parent/guardian of, with what is waiting for my approval. Scoped to the signed-in member.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-children/route.ts` |

## `GET` /api/member/my-dues

> GET /api/member/my-dues
> What the signed-in person has coming up to pay: unpaid charges with their due dates and the next instalments on a payment plan.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-dues/route.ts` |

## `GET | POST | DELETE` /api/member/my-family

> GET/POST/DELETE /api/member/my-family
>
> M4 — Family account linking (self-service).
>
> - GET: return family + members when the current session member is primary contact
> - POST: link another member into the family (DOB verification)
> - DELETE: unlink a member from the family (primary contact only)

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `targetMemberId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-family/route.ts` |

## `GET` /api/member/my-fees

> GET /api/member/my-fees
>
> Returns a structured, hierarchical view of all fees for the currently
> authenticated member, grouped by season year and entity level.
>
> Sources aggregated:
>   - payments collection  (registration fees — line items with association/club attribution)
>   - role_requests        (role assignment fees — inline on the request document)
>
> Query params:
>   year?  — filter to a specific season year (e.g. "2025"). Defaults to current year.
>            Pass "all" to return every year grouped.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `year` |
| Source | `app/api/member/my-fees/route.ts` |

## `GET` /api/member/my-match

> GET /api/member/my-match?fixtureId=   the signed-in umpire's own page for one match they are appointed to:
> teams, time, venue, role, the other umpires, their own pay for it, and the state of their report.
> Only the signed-in person's own pay is returned, and only names (no contact details) for the other umpires.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `fixtureId` |
| Source | `app/api/member/my-match/route.ts` |

## `GET` /api/member/my-nominations

> GET /api/member/my-nominations
> Every rep nomination that involves the signed-in person: ones where they are the nominee (their own, or put
> forward by someone else) and ones they made for other people. Scoped to the session, with no lookup form.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-nominations/route.ts` |

## `GET` /api/member/my-officiating

> GET /api/member/my-officiating
> The signed-in person's umpiring and technical-official record: this season and all time, what is ahead and what awaits a reply.
> Empty (hasAny false) for people who have never officiated.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-officiating/route.ts` |

## `GET` /api/member/my-pay

> GET /api/member/my-pay
> Everything this person is paid for, across every association and club: each service with where it is up to
> (allocated → accepted → completed → approved → paid), what it pays for the level of match, and what's still owed.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-pay/route.ts` |

## `GET | PATCH` /api/member/my-profile

> GET  /api/member/my-profile
>   Returns the member record linked to the current session's memberId,
>   together with the 5 most-recent self-service change-log entries.
>
> PATCH /api/member/my-profile
>   Allows a logged-in member to update the subset of fields they are
>   permitted to edit without admin involvement:
>     • contact.phone / contact.mobile
>     • contact.emergencyContact.*
>     • address.*
>     • medical.notes / medical.optOut
>
>   Admin-locked fields (stored as member.lockedFields[]) are rejected with 403.
>   Every successful update writes a member_change_logs entry tagged with
>   selfService:true so the admin history view can differentiate self-edits
>   from admin edits.
>
> No special permission is required beyond being authenticated with a memberId
> in the session — the endpoint is inherently scoped to the caller's own record.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-profile/route.ts` |

## `PATCH` /api/member/my-profile/details

> PATCH /api/member/my-profile/details
> Self-service edits to the wider profile: personal preferences, emergency contacts, healthcare,
> medical details and blue card. Scoped to the signed-in member's own record; admin field locks
> (member.lockedFields) are honoured; every change is written to member_change_logs.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-profile/details/route.ts` |

## `POST | DELETE` /api/member/my-profile/medical-items

> Conditions / allergies with their prescribed medications — one row at a time.
>   POST   { item: { id?, kind, name, medications: [{name, dose}] } }  → add (no id) or update a row
>   DELETE ?id=…                                                       → delete a row
> Scoped to the signed-in member's own record; admin field locks are honoured; changes are logged.
> The legacy flat strings (conditions/medications/allergies) are kept in sync.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-profile/medical-items/route.ts` |

## `POST | DELETE` /api/member/my-profile/photo

> POST   /api/member/my-profile/photo  { dataUrl }  — set or replace your own profile photo
> DELETE /api/member/my-profile/photo               — remove it
> Scoped to the signed-in member; honours an admin lock on personalInfo.photoUrl; audit-logged.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-profile/photo/route.ts` |

## `GET` /api/member/my-roles

> GET /api/member/my-roles
>
> Returns the current member's live role assignments with expiry state.
> Used by the My Registrations page to show renewal prompts.
>
> Response shape:
>   {
>     roles: EnrichedRoleAssignment[]
>     expiringSoon: EnrichedRoleAssignment[]   — expires within WARN_DAYS
>     expired: EnrichedRoleAssignment[]         — past expiresAt, still active:true
>   }

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-roles/route.ts` |

## `GET` /api/member/my-stats

> GET /api/member/my-stats
> The signed-in member's own playing numbers (games, goals, per team…). Own record only.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-stats/route.ts` |

## `GET | PATCH` /api/member/my-technical-appointments

> GET   /api/member/my-technical-appointments                          → my competition-wide technical appointments
> PATCH { appointmentId, allocationStatus: "accepted" | "declined" }  → reply to one

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-technical-appointments/route.ts` |

## `GET | PATCH` /api/member/my-umpire-assignments

> GET/PATCH /api/member/my-umpire-assignments
>
> Self-service for officials: list league fixtures where the session member is
> assigned as an umpire (matched via register memberId or umpire number), and
> accept/decline allocation offers.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Body validated by | `PatchMyUmpireAssignmentBodySchema` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/my-umpire-assignments/route.ts` |

## `GET` /api/member/my-umpire-payments

> GET /api/member/my-umpire-payments
> An umpire's own statement across every association, keyed on their person id.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/my-umpire-payments/route.ts` |

## `GET` /api/member/nomination-options

> GET /api/member/nomination-options?season=2026
> The signed-in member's view of every open representative team (age group) with, per position,
> whether they may nominate and why not. Rules live in lib/nominations/positions.ts.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `season` |
| Source | `app/api/member/nomination-options/route.ts` |

## `POST` /api/member/nominations

> POST /api/member/nominations  { season, ageGroup, position, notes? }
> Self-nomination for a staff position (head coach, assistant coach, manager, selector).
> Player nominations keep their own flow (fees, medical verification) and are refused here.
> The same eligibility rules as the options endpoint are re-checked on the server.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/nominations/route.ts` |

## `GET | PUT` /api/member/notification-preferences

> GET /api/member/notification-preferences  → { prefs, live }   (live = channels that deliver today)
> PUT /api/member/notification-preferences  → body is a partial { enabled?, levels?, categories? }; returns the saved prefs
> Stored on the member (members.notificationPrefs). Always the signed-in member's own.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/notification-preferences/route.ts` |

## `GET | PATCH` /api/member/notifications

> GET  /api/member/notifications
>   Returns all undismissed, unexpired in-app notifications for the current
>   session's member.  Called on mount by the RenewalReminderBanner component.
>
> PATCH /api/member/notifications?notificationId=<id>
>   Dismisses a single notification (sets dismissedAt to now).  The banner
>   hides it optimistically; this call persists the dismissal.
>
> Both routes are scoped to the caller's own memberId — no additional
> permission is required beyond being authenticated with a memberId in
> the session.
>
> Collection: member_notifications
> Document shape:
>   {
>     notificationId: string;      // "notif-<uuid>"
>     memberId:       string;
>     type:           "renewal_reminder";
>     seasonYear:     string;
>     title:          string;
>     message:        string;
>     link:           string;      // /admin/my-registrations?role=member&clubId=...
>     clubId:         string;
>     clubName

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `inbox`, `notificationId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/notifications/route.ts` |

## `GET | POST | DELETE` /api/member/open-matches

> GET    /api/member/open-matches                 → upcoming matches that still need officials, and whether I could take each
> POST   { fixtureId }                            → "I can do this": tell the coordinator I'm willing (re-checked on the server)
> DELETE ?fixtureId=                              → withdraw
> Only for people on an association's official register. The coordinator makes the allocation.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `fixtureId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/open-matches/route.ts` |

## `GET | POST | DELETE` /api/member/open-technical

> GET    /api/member/open-technical                         → technical roles still to fill that I hold and could do
> POST   { seasonCompetitionId, roleKey }                   → "I can do this"
> DELETE ?seasonCompetitionId=&roleKey=                     → withdraw
> The coordinator makes the appointment.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `seasonCompetitionId`, `roleKey` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/open-technical/route.ts` |

## `GET | POST` /api/member/payments/checkout

> POST /api/member/payments/checkout   { paymentIds: string[], method }
> GET  /api/member/payments/checkout?ids=a,b   which ways of paying are open for these payments
> A signed-in member pays their own pending payments by card, PayPal, PayID, bank transfer or cash.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `ids` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/payments/checkout/route.ts` |

## `POST` /api/member/payments/simulate

> POST /api/member/payments/simulate
>
> Dummy/test payment endpoint. Simulates a successful payment for outstanding
> fees without involving a real payment gateway.
>
> In production, this flow would be replaced by a Stripe webhook handler that
> performs the same database writes after confirming a real payment intent.
>
> Supports two item types:
>   1. "payment"      — an existing payments record (pending registration fee)
>                       → marks the payment as "paid"
>   2. "role-request" — a role_request with requiresFee=true
>                       → creates a payment record, then marks the request
>                          as feePaid=true and advances to awaiting_approval
>
> Body:
>   {
>     items: Array<{ type: "payment" | "role-request"; sourceId: string }>
>   }
>
> Response:
>   {
>     paymentRef: string       — human-readable receipt reference
>     paidAt: string           — ISO timestamp
>     itemsProcess

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/payments/simulate/route.ts` |

## `GET | PUT` /api/member/payout-details

> GET/PUT /api/member/payout-details — how this person wants to be paid, shared by every association and club that pays them.

| | |
|---|---|
| Access | Signed-in user |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/payout-details/route.ts` |

## `GET` /api/member/people-search

> GET /api/member/people-search?q=smi
> Name look-up for linking related people (parent, child, partner…). Limited on purpose:
> signed-in members only, at least 3 characters, members of your own club — or of another club when
> `&clubId=` names one (searching is always scoped to one club, never the whole database) — and only
> id + name come back, plus phone/email ONLY for members who have not made their contact details private
> (used to pre-fill an emergency contact). Never dates of birth or addresses.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `q`, `clubId` |
| Source | `app/api/member/people-search/route.ts` |

## `GET | PUT` /api/member/photo-visibility

> eslint-disable @typescript-eslint/no-explicit-any

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/photo-visibility/route.ts` |

## `GET | POST` /api/member/privacy

> /api/member/privacy
>   GET   your own privacy requests
>   POST  { type, details? } make a request about your own information
> A copy of your data and "stop marketing" are done straight away. Corrections and restrictions go to your club
> or association; erasure also needs an administrator to confirm who is asking, then a second one to approve.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/privacy/route.ts` |

## `PATCH` /api/member/privacy/{id}

> PATCH /api/member/privacy/[id]  { action: "withdraw" } — take back your own open request.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/privacy/[id]/route.ts` |

## `GET` /api/member/privacy/export

> GET /api/member/privacy/export — a copy of everything we hold about you, as a JSON file. Done on the spot,
> and logged as a completed access request so there is a record of what was provided and when.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/privacy/export/route.ts` |

## `GET` /api/member/profile-options

> GET /api/member/profile-options — titles, genders and relationship names for the My Details type-aheads.
> Any signed-in person may read these (they are plain pick-lists, not member data).

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/member/profile-options/route.ts` |

## `GET | POST` /api/member/protection

> /api/member/protection
>   GET   your protection status, and your children's (as their guardian)
>   POST  { action: "enable" | "request_off", note, childId? }
> Switching on is immediate; a reviewer then confirms it. Switching off needs a reviewer's approval.
> The reason is kept for reviewers only.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/protection/route.ts` |

## `POST` /api/member/push/subscribe

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/push/subscribe/route.ts` |

## `POST` /api/member/push/unsubscribe

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/push/unsubscribe/route.ts` |

## `GET` /api/member/push/vapid-public-key

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/push/vapid-public-key/route.ts` |

## `GET` /api/member/registration-summary

> GET /api/member/registration-summary[?memberId=]
>  - a member sees their own summary
>  - club / association admins see the same limited summary for members in their scope
> Never returns contact, address, medical, family, blue-card or login data.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `memberId` |
| Source | `app/api/member/registration-summary/route.ts` |

## `GET | POST` /api/member/role-appointments

> Role appointments.
>   GET  ?box=inbox (default) → invitations sent to me (pending first)
>        ?box=sent            → invitations I sent
>        ?box=org             → everything in my organisation (needs Users & Roles read, or a legacy admin)
>   POST { roleKey, memberId, teamIds?, ageGroups?, repSquadIds?, fixtureIds?, season?, expiresAt?, termLabel?, message? } → invite
> The role itself is only created when the nominee accepts (see [id]/route.ts).

| | |
|---|---|
| Access | Signed-in member (own data) |
| Query parameters | `box` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/role-appointments/route.ts` |

## `POST` /api/member/role-appointments/{id}

> POST /api/member/role-appointments/{id}  { action: "accept" | "decline" | "withdraw" | "guardian-approve" | "guardian-refuse" }
>  • accept / decline — only the invited member. Accepting creates the role holding on their record.
>  • withdraw — only the person who sent it (or a super-admin), while it is still pending.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/role-appointments/[id]/route.ts` |

## `GET` /api/member/role-appointments/options

> GET /api/member/role-appointments/options — roles the signed-in person may appoint in their current organisation.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/member/role-appointments/options/route.ts` |

## `GET` /api/member/role-appointments/scope-options

> GET /api/member/role-appointments/scope-options — the teams and age groups of the current club, for scoped roles.

| | |
|---|---|
| Access | Signed-in user |
| Source | `app/api/member/role-appointments/scope-options/route.ts` |

## `GET` /api/member/rsvp

> GET /api/member/rsvp → "can you play?" requests for me (and my children, as their parent): upcoming, with my answer.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/rsvp/route.ts` |

## `POST` /api/member/rsvp/{inviteId}

> POST /api/member/rsvp/<inviteId> { answer: "in" | "maybe" | "out", note? } → answer for myself, or for my child as their parent.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `inviteId` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/rsvp/[inviteId]/route.ts` |

## `GET | PUT` /api/member/search-visibility

> /api/member/search-visibility
>   GET  your setting, and whether you can use it (adults only)
>   PUT  { listed: boolean } choose whether your name can be found in your club's website search

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/search-visibility/route.ts` |

## `GET | POST` /api/member/shifts

> GET  /api/member/shifts   → my shifts, and shifts at my club that need people or cover
> POST /api/member/shifts   { shiftId, action: "signup" | "takeover" | "release" | "swap" | "keep" }

| | |
|---|---|
| Access | Signed-in member (own data) |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/shifts/route.ts` |

## `GET` /api/member/sponsors

> GET /api/member/sponsors
> The partners and sponsors of the signed-in person's club and the associations above it, for the bottom bar.
> Logos and links are public information (the same ones shown on the public site); nothing personal is returned.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/sponsors/route.ts` |

## `GET` /api/member/stats/coach-analytics

> GET /api/member/stats/coach-analytics
>
> Season rollups for the logged-in staff user (coachUserId) or member coach (coachMemberId).

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/stats/coach-analytics/route.ts` |

## `GET` /api/member/stats/playing-history

> GET /api/member/stats/playing-history
>
> Playing history + aggregates for the logged-in member session.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/stats/playing-history/route.ts` |

## `GET` /api/member/surveys

> GET /api/member/surveys
> The surveys I've been asked to answer (open ones I haven't done, plus ones I've done), for My surveys and the pop-up.

| | |
|---|---|
| Access | Signed-in member (own data) |
| Source | `app/api/member/surveys/route.ts` |

## `GET | POST` /api/member/surveys/{id}

> GET  /api/member/surveys/{id}                      the survey to answer
> POST /api/member/surveys/{id}  { answers }         submit
> POST /api/member/surveys/{id}  { decline: true }   "not now": stops the pop-up

| | |
|---|---|
| Access | Signed-in member (own data) |
| Path parameters | `id` |
| Audit log | Yes, writes are recorded |
| Source | `app/api/member/surveys/[id]/route.ts` |

