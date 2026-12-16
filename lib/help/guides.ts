// lib/help/guides.ts
// The Help centre's role guides. One place, written in plain language; the page, the search and a test that every
// linked screen exists all read from here. (docs/handbook/USER_GUIDES.md is the longer printed version.)

export interface HelpItem { title: string; body: string; href?: string }
export interface Guide { id: string; title: string; who: string; items: HelpItem[] }

export const GUIDES: Guide[] = [
  {
    id: "everyone", title: "Everyone", who: "Anyone with an account",
    items: [
      { title: "Sign in and out", body: "Sign in from your association's or club's website. Use Forgot password if needed. After you sign out you return to the home page.", href: "/login" },
      { title: "Two-step verification", body: "Add a second step to your sign-in for extra safety.", href: "/two-step" },
      { title: "Choose how you hear from us", body: "Pick the channels you want for notifications: in the app, email, text, WhatsApp or push, in your notification settings.", href: "/admin/notifications" },
      { title: "Report something wrong on a page", body: "Use Report a problem (bottom of club pages, top of admin pages). Tell us what you were doing and what you saw. Never include passwords." },
      { title: "Raise a concern", body: "Report conduct or safety concerns, signed in or anonymously, and check progress later.", href: "/report-concern" },
    ],
  },
  {
    id: "player", title: "Player or member", who: "Players and members",
    items: [
      { title: "See my games", body: "Your upcoming games and where to be.", href: "/competitions/my-fixtures" },
      { title: "Say when I can't play or travel", body: "Record your availability so selectors and coaches know.", href: "/admin/my-availability" },
      { title: "See my notifications", body: "The bell at the top, or the full list.", href: "/admin/notifications" },
      { title: "Renew my membership", body: "Use the renewal banner or your member page." },
      { title: "See, correct, or ask for a copy of my data", body: "Your privacy page lets you see your information, ask for a correction, or ask for a copy or removal.", href: "/admin/my-privacy" },
      { title: "Nominate for a representative team", body: "Put your name forward when nominations are open.", href: "/nominate" },
      { title: "What's public about me", body: "Your profile is private unless you choose to make it public. In a published representative team you have a short public bio; your photo shows only if you have allowed it, otherwise your initials." },
    ],
  },
  {
    id: "parent", title: "Parent or guardian", who: "Parents and guardians",
    items: [
      { title: "My children", body: "Lists the children linked to you. See their games, give or withdraw consents (such as photos and media) per child, and act for them.", href: "/admin/my-children" },
      { title: "Children's privacy", body: "Children's profiles are never public and don't appear in public search." },
      { title: "Chat for young players", body: "Chat for young players includes a guardian, and you can see what is said." },
      { title: "Your child's data", body: "Ask for their data, a correction or removal through My privacy.", href: "/admin/my-privacy" },
    ],
  },
  {
    id: "coach", title: "Coach or team manager", who: "Coaches and team managers",
    items: [
      { title: "Build the squad", body: "Choose the squad and, for representative teams, record the final squad and any cuts. Each team needs at least one goalkeeper (a rep team may have up to two).", href: "/admin/squads" },
      { title: "Team outlook", body: "Check who is available, injured or suspended, and whether the squad rules are met. Competitions that play a smaller game (juniors) can set their own squad size in the competition settings." },
      { title: "Score a game live", body: "Open your game, set the starting line-up (it must include a goalkeeper), then record goals, cards and substitutions as they happen. If your competition uses bonus-goal attempts or a shootout, the screens offer them at the right moment.", href: "/admin/scorer" },
      { title: "Confirm the result", body: "Before a game is finalised, the managers or coaches of both teams check the details and confirm. Goals, cards and shootout can be changed on the live screen until then." },
      { title: "A result looks wrong", body: "Raise a result dispute after the game." },
    ],
  },
  {
    id: "umpire", title: "Umpire", who: "Umpires and officials",
    items: [
      { title: "My appointments", body: "Accept or decline, and see where and when.", href: "/my-umpiring" },
      { title: "My match page", body: "Open Match details on any appointment for the teams, time, venue and directions, who you are umpiring with, your pay for that match, your report status, and an add-to-calendar button.", href: "/my-umpiring" },
      { title: "My pay", body: "What is owed and what has been paid.", href: "/my-pay" },
      { title: "Match report", body: "After a game, use Match report next to that game. Reports are due 90 minutes after the scheduled start. Include cards, injuries and anything the association should know.", href: "/my-umpiring" },
      { title: "Mentor feedback for me", body: "The feedback an umpire mentor wrote about you: a rating out of 10 and written positives and recommendations.", href: "/my-umpiring/mentor" },
      { title: "Writing mentor feedback", body: "If you are marked as a mentor on the official register, you can write a report on the umpires at a game you observed." },
    ],
  },
  {
    id: "volunteer", title: "Volunteer", who: "Canteen, scoring and setup helpers",
    items: [
      { title: "My shifts", body: "The roles you've signed up for or been given. Confirm or release a shift as early as you can so someone else can fill it.", href: "/admin/my-shifts" },
    ],
  },
  {
    id: "selector", title: "Selector or rep convenor", who: "Selectors and representative convenors",
    items: [
      { title: "Set up the team", body: "Create the representative team and tournament, and set the age group and rules." },
      { title: "Run nominations", body: "Open nominations and review the nominated players." },
      { title: "Select and publish", body: "Choose the squad, record cuts and publish the team. Everyone in a published team, including under-18s, gets a public bio with no private information." },
      { title: "Request approvals", body: "Use the board to request approvals where your association requires them." },
    ],
  },
  {
    id: "club-admin", title: "Club administrator", who: "Club administrators and committee",
    items: [
      { title: "Dashboard", body: "Members, teams, money owed and tasks waiting." },
      { title: "Members", body: "Add, import, renew and update. Add and edit buttons only appear if your role allows them." },
      { title: "Aim an announcement", body: "Narrow an announcement by team, age, role (coaches, umpires, volunteers and so on) or to people who haven't paid or registered this season. A preview shows how many people it reaches and lists who. Start from a template, or save your own.", href: "/admin/announcements" },
      { title: "Announcements", body: "Message your members. Choose who and which channels.", href: "/admin/announcements" },
      { title: "Club health", body: "How your club's setup and compliance look. Fix anything marked as needing attention.", href: "/admin/club-health" },
      { title: "Handing a role over", body: "Use the checklist so the old holder loses access and the new one has what they need.", href: "/admin/admin-handover" },
      { title: "Privacy requests", body: "Requests from members to see or remove their data. Reply within 30 days.", href: "/admin/privacy-requests" },
      { title: "Privacy incidents", body: "Record a privacy incident the moment you learn of it.", href: "/admin/privacy-incidents" },
      { title: "Reported problems", body: "What people reported as broken or wrong on your pages.", href: "/admin/problem-reports" },
      { title: "Sponsor bookings", body: "Who is booked, for which dates and where, and how much has been delivered.", href: "/admin/sponsor-bookings" },
      { title: "Close a season", body: "Optionally close a season to registrations, results or fee changes on your own date, and reopen with a reason.", href: "/admin/season-locks" },
    ],
  },
  {
    id: "assoc-admin", title: "Association administrator", who: "Association administrators",
    items: [
      { title: "Everything a club administrator can do", body: "Across the clubs of your association, but only your own association's data." },
      { title: "Official register and appointments", body: "Mark who is an umpire mentor and manage appointments." },
      { title: "Match and mentor reports", body: "Reports by game, with overdue ones shown." },
      { title: "Communications", body: "Choose which digests your association sends, including the weekly administrator email." },
      { title: "Club support view", body: "From the clubs list, open a club's Support view to see its setup checklist, administrators and anything overdue." },
      { title: "Access matrix", body: "Decide who can only view and who can edit each area." },
      { title: "Competitions", body: "Seasons, grades, draws, results, ladders, finals, shootout and bonus-goal settings." },
      { title: "Rules for officials' time", body: "Set the minimum gap between an official's matches, extra travel time when the next match is at a different venue, and a limit on venues in one day. Rules can block (with an override reason) or only warn." },
      { title: "Season rollover", body: "Create next season's competitions, teams and fees, renew members and move players up age groups. Each step shows a preview before anything is changed." },
      { title: "Reports and scheduled emails", body: "Insight reports, share links, and reports emailed on a schedule.", href: "/admin/insights" },
    ],
  },
];

/** The guide to open first for a signed-in role. */
export function guideForRole(role: string | null | undefined): string {
  const r = String(role ?? "");
  if (r === "super-admin" || r === "association-admin" || r.startsWith("assoc-")) return r === "assoc-selector" ? "selector" : "assoc-admin";
  if (r === "club-admin" || r === "club-committee" || r === "registrar") return "club-admin";
  if (r === "coach" || r === "manager") return "coach";
  if (r === "umpire" || r === "technical-official") return "umpire";
  if (r === "volunteer") return "volunteer";
  if (r === "team-selector") return "selector";
  if (r === "parent" || r === "guardian") return "parent";
  if (r) return "player";
  return "everyone";
}

export interface Hit { guide: Guide; item: HelpItem }

/** Items matching every word typed, best (title) matches first. */
export function searchHelp(query: string, guides: Guide[] = GUIDES): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const hits: (Hit & { score: number })[] = [];
  for (const guide of guides) for (const item of guide.items) {
    const title = item.title.toLowerCase(), all = `${title} ${item.body.toLowerCase()} ${guide.title.toLowerCase()}`;
    if (!words.every((w) => all.includes(w))) continue;
    hits.push({ guide, item, score: words.filter((w) => title.includes(w)).length });
  }
  return hits.sort((a, b) => b.score - a.score).map(({ guide, item }) => ({ guide, item }));
}
