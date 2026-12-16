# User guides by role

Version 1.0, December 2026. Short, task-based guides. Menu names can differ slightly between associations because menus follow your role and your association's settings. If you can't see something described here, your role doesn't include it; ask your club or association administrator.

The in-app version of these guides is the Help centre at `/help`, with search and a guide per role (its source is `lib/help/guides.ts`; a test checks that every screen it links to exists).

**Everyone:** sign in from your association's or club's website. Use "Forgot password" if needed. You can switch on two-step verification, and choose how you get notifications (in the app, email, text, WhatsApp, push) under your notification settings. After signing out you return to the home page.

---

## 1. Player or member

| I want to | Go to |
|---|---|
| See my upcoming games and where to be | Competitions, **My fixtures** (`/competitions/my-fixtures`) |
| Say when I can't play or travel | **My availability** (`/admin/my-availability`) |
| See my notifications | The bell, or **Notifications** (`/admin/notifications`) |
| Renew my membership | The renewal banner or your member page |
| See, correct, or ask for a copy of my data | **My privacy** (`/admin/my-privacy`) |
| Nominate for a representative team | **Nominate** (`/nominate`) |

Your public profile is private unless you choose to make it public. In a published representative team you will have a short public bio; your photo shows only if you have allowed it, otherwise your initials show.

## 2. Parent or guardian

- **My children** (`/admin/my-children`) lists the children linked to you. You can see their fixtures, give or withdraw consents (for example photos and media) per child, and act for them.
- Children's profiles are never public, and they don't appear in public search.
- Chat for young players includes a guardian, and you can see what is said.
- Ask for your child's data, a correction, or erasure through **My privacy**.

## 3. Coach or team manager

1. **Squads** (`/admin/squads`): build the squad and, for representative teams, record the final squad and any cuts. Each team needs at least one goalkeeper (a rep team may have up to two).
2. **Team outlook:** check who is available, who is injured or suspended, and whether the squad rules are met.
3. **Live scoring** (`/admin/scorer`): open your game, set the starting line-up (it must include a goalkeeper), then record goals, cards and substitutions as they happen. When a goal is scored in open play, the bonus-goal attempt (one attempt, scorer against the goalkeeper) is offered if your competition uses it, and it shows in a different colour. If a shootout is needed, use the shootout screen.
4. **Before the game is finalised,** the managers or coaches of both teams check the details and confirm. Goals, cards and shootout can be changed on the live screen until then. "Players and goals" only sets who played.
5. If a result looks wrong afterwards, raise a **result dispute**.

## 4. Umpire

Open **My umpiring** (`/my-umpiring`).

- **Appointments:** accept or decline, and see where and when.
- **Pay:** **My pay** (`/my-pay`) shows what is owed and paid.
- **Match report:** after a game, use **Match report** next to that game (`/my-umpiring/report/<game>`). Reports are due 90 minutes after the scheduled start. Say what happened, including cards, injuries and anything the association should know.
- **Mentor feedback for me:** (`/my-umpiring/mentor`) shows the feedback an umpire mentor wrote about you: a rating out of 10 and written positives and recommendations for positioning and movement, rules, body language and demeanor, how you work with players and officials, teamwork with the other umpire, and other.
- **Mentors:** if you are marked as a mentor on the official register, **Mentor feedback** lets you write a report on the umpires at a game you observed (`/my-umpiring/mentor/<game>`).

## 5. Volunteer

**My shifts** (`/admin/my-shifts`) lists the roles you've signed up for or been given (canteen, scoring, setup). Confirm or release a shift as early as you can so someone else can fill it.

## 6. Selector or rep convenor

1. Create the representative team and tournament, set the age group and rules.
2. Run **nominations** and review the nominated players.
3. Select the squad, record cuts, and publish the team. Everyone in a published team, including under-18s, gets a public bio with no private information.
4. Use the **board** to request approvals where your association requires them.

## 7. Club administrator

- **Dashboard:** members, teams, money owed, and tasks waiting.
- **Members:** add, import, renew and update. Add and edit buttons only appear if your role allows them.
- **Teams and fixtures:** manage your teams; fixtures normally come from the association.
- **Announcements** (`/admin/announcements`): message your members; choose who and which channels.
- **Club health** (`/admin/club-health`): how your club's setup and compliance look. Fix anything marked as needing attention.
- **Handover** (`/admin/admin-handover`): when a role changes hands, use the checklist so the old holder loses access and the new one has what they need.
- **Privacy:** requests from members to see or remove their data appear in **Privacy requests** (`/admin/privacy-requests`). Each has a due date: reply within 30 days. A privacy incident goes in **Privacy incidents** (`/admin/privacy-incidents`) the moment you learn of it.
- Your club's pages (logo, colours, contact, ground) are on the club settings screens. Public club pages look the same signed in or out.

## 8. Association administrator

- Everything a club administrator can do, across the clubs of your association, but only your own association's data.
- **Official register and appointments:** `/admin/associations/<id>/official-register`. Mark who is an umpire mentor.
- **Match reports** and **mentor reports:** `/admin/associations/<id>/match-reports` and `.../mentor-reports` list reports by game, and show which are overdue.
- **Communications:** `/admin/associations/<id>/communications`. Choose which digests your association sends, including the weekly administrator email.
- **Club support view:** from the clubs list, open a club's **Support view** (`/admin/clubs/<id>/support`) to see its setup checklist, administrators and anything overdue, so you can help without asking them to send screenshots.
- **Access matrix:** decide who can only view and who can edit each area.
- **Competitions:** seasons, grades, draws, results, ladders, finals, shootout and bonus-goal settings. You can change these at setup and afterwards.
- **Training outbox** (`/admin/training-outbox`) on the training site shows what would have been sent.

## 9. Getting help

- Ask your club or association administrator first.
- If you've found something wrong on a page, use **Report a problem**, or tell your administrator what you were doing and what you saw.
- Never send passwords by email or message; nobody legitimate will ask for yours.
