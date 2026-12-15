// lib/admin/associationHub.ts
// What the association portal offers, grouped the way an association runs its year. Pure: the page filters it by what the
// signed-in role may open.
export interface HubLink { label: string; desc: string; href: string }
export interface HubGroup { key: string; title: string; blurb: string; links: HubLink[] }

export function associationHubGroups(id: string): HubGroup[] {
  const a = (p: string) => `/admin/associations/${encodeURIComponent(id)}${p}`;
  return [
    {
      key: "competitions", title: "Tournaments & competitions",
      blurb: "When tournaments are held, and the standard competitions and how they are formed.",
      links: [
        { label: "Tournaments", desc: "Dates, venues and entry rules for representative tournaments", href: "/admin/tournaments" },
        { label: "Competitions & league setup", desc: "Standard competitions, divisions and how they are formed", href: a("/competitions") },
        { label: "Competition panel", desc: "Run a season: teams, ladder, officials, publishing", href: a("/competition-panel") },
        { label: "Draw generator", desc: "Build the fixtures for a competition", href: a("/draw-generator") },
        { label: "Weather and ground closures", desc: "Postpone or cancel a day's matches at a ground and tell everyone at once", href: a("/weather") },
        { label: "Fixtures console", desc: "Reschedule and manage the fixtures day to day", href: a("/fixtures-console") },
        { label: "Finals", desc: "Finals series and grand finals", href: a("/finals") },
        { label: "Season roll-over", desc: "Start next season from this one", href: a("/season-rollover") },
        { label: "Publishing", desc: "What the public sees of the season", href: a("/publishing") },
      ],
    },
    {
      key: "representative", title: "Representative teams & nominations",
      blurb: "Nomination periods open by age division, who is eligible, and how squads are chosen.",
      links: [
        { label: "Nomination periods & eligibility", desc: "Opens and closes by age division. Shows who can nominate for each", href: "/admin/nominations" },
        { label: "Nomination windows", desc: "Open a window, as an event, for players, coaches or selectors", href: "/admin/nomination-windows?new=rep-team" },
        { label: "Selection policy", desc: "The rules for choosing representative squads", href: a("/selection-policy") },
        { label: "Selection panels", desc: "Panel members, scoring and squads", href: "/admin/selection-panel" },
        { label: "Selection events", desc: "Trials and training days", href: "/admin/selection-events" },
        { label: "Selection appeals", desc: "Appeals against selection decisions", href: "/admin/selection-appeals" },
        { label: "Representative", desc: "Representative programs and teams", href: "/admin/representative" },
      ],
    },
    {
      key: "officials", title: "Coaches, selectors & officials",
      blurb: "Ask the clubs and associations that report to you for coaches, selectors and officials.",
      links: [
        { label: "Call for coach nominations", desc: "Choose whether clubs and/or associations below see it", href: "/admin/nomination-windows?new=assoc-position" },
        { label: "Call for selector nominations", desc: "Same options: associations and/or clubs below", href: "/admin/nomination-windows?new=assoc-position" },
        { label: "Official register", desc: "Umpires", href: a("/official-register") },
        { label: "Technical officials register", desc: "Directors, managers, timing judges and other roles", href: a("/technical-register") },
        { label: "Officiating report", desc: "Appointments and workload", href: a("/officiating-report") },
        { label: "Umpire match reports", desc: "Reports handed in and still due", href: a("/match-reports") },
        { label: "Umpire mentor reports", desc: "Mentor ratings and feedback on umpires", href: a("/mentor-reports") },
        { label: "Umpire honoraria", desc: "Payments to officials", href: a("/umpire-payments") },
        { label: "Tournament official costs", desc: "Daily fees, per diem, travel and accommodation for our officials at tournaments", href: a("/tournament-official-costs") },
      ],
    },
    {
      key: "events", title: "Events & communication",
      blurb: "Events can be kept to this association, or shared with the associations and/or clubs below.",
      links: [
        { label: "Events", desc: "Association events and nomination dates", href: a("/events") },
        { label: "Announcements", desc: "Messages to members, with the same sharing choices", href: "/admin/announcements" },
        { label: "Communications", desc: "Email, SMS and the communication hub", href: a("/communications") },
        { label: "Website", desc: "Header picture, menu names, your own pages and sponsors", href: a("/website") },
        { label: "News sharing", desc: "Choose whether your news also shows on the sites below you", href: a("/news-flowdown") },
        { label: "Advertising rules", desc: "Keep kinds of sponsor off every sponsor bar at and below you", href: a("/ad-rules") },
      ],
    },
    {
      key: "people", title: "Clubs & associations below",
      blurb: "The organisations that report to you.",
      links: [
        { label: "Clubs", desc: "Clubs in this association", href: "/admin/clubs" },
        { label: "Associations", desc: "Associations that report to this one", href: "/admin/associations" },
        { label: "Registrations", desc: "Association registrations", href: "/admin/association-registrations" },
        { label: "Players in two teams", desc: "Players down for two teams on matches that clash", href: a("/player-clashes") },
        { label: "Player pool", desc: "Players not in the rep team, offered by age group to associations at your level", href: "/admin/player-pool" },
        { label: "Duplicate members", desc: "Find people with two records and merge them (undo for 30 days)", href: a("/duplicates") },
        { label: "Positions & committee", desc: "Committee roles and who holds them", href: a("/edit") },
      ],
    },
    {
      key: "venues", title: "Venues, fees & finance",
      blurb: "Where games are played and what it costs.",
      links: [
        { label: "Venues & pitches", desc: "Grounds, pitches and their calendars", href: a("/venues") },
        { label: "Pitch calendar", desc: "Blocks and bookings", href: a("/venue-calendar") },
        { label: "Affiliation fees", desc: "Yearly fee clubs pay you per member, due 30 June, with reminders", href: a("/affiliation") },
        { label: "Fees", desc: "Registration and membership fees", href: a("/fees") },
        { label: "Financials", desc: "Income, spend and reports", href: a("/financials") },
        { label: "Fines", desc: "Fines issued and owed: mark paid or waive", href: a("/fines") },
      ],
    },
  ];
}
