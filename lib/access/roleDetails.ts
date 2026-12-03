// lib/access/roleDetails.ts
// The written side of each club role, from the "Roles" sheet of the Sports Club Roles, Responsibilities and App
// Access workbook: what the role is for, what it does, what it can and must never view, edit or remove.
// A club can edit these for its own copy of a role (see orgMatrix.ts).

export interface RoleDetails {
  description: string;
  responsibilities: string;
  canView: string;
  canEdit: string;
  canRemove: string;
  neverView: string;
  neverEdit: string;
}

export const ROLE_DETAIL_FIELDS: { key: keyof RoleDetails; label: string; help: string }[] = [
  { key: "description", label: "What the role is", help: "A short description of the role" },
  { key: "responsibilities", label: "Responsibilities", help: "What the person in this role is expected to do" },
  { key: "canView", label: "Can view", help: "What they can see in the app" },
  { key: "canEdit", label: "Can edit / create", help: "What they can add or change" },
  { key: "canRemove", label: "Can remove / delete", help: "What they can remove or end" },
  { key: "neverView", label: "Must never view", help: "What is kept from them" },
  { key: "neverEdit", label: "Must never edit or remove", help: "What they can never change" },
];

export const ROLE_DETAILS: Record<string, RoleDetails> = {
 "club:president": {
  "description": "Elected leader of the club and chair of the committee. Sets direction and is the public face of the club.",
  "responsibilities": "Chairs committee and general meetings; signs off major decisions; approves role appointments; represents the club to the association, council and sponsors; handles escalated disputes.",
  "canView": "Club settings; all members' names and contact details; team lists; fixtures and results; finance summaries and reports; committee documents and minutes; incident summaries (no confidential detail); volunteer rosters; sponsorship.",
  "canEdit": "Club settings; committee documents; news posts; role assignments (on committee resolution).",
  "canRemove": "Committee documents they created; news posts; can end a role assignment (on committee resolution).",
  "neverView": "Medical and injury details; confidential complaint and child safety case files (unless the matter is escalated to them by the Child Safety Officer); full payment card or bank details.",
  "neverEdit": "Financial transactions; registration records; audit log; their own role or permissions."
 },
 "club:vice-president": {
  "description": "Deputy to the President, often leading a portfolio such as juniors or facilities.",
  "responsibilities": "Acts as President when needed; leads assigned portfolio or sub-committee; supports committee decisions.",
  "canView": "Same as President.",
  "canEdit": "Committee documents; news posts; records in their assigned portfolio.",
  "canRemove": "Their own drafts and documents.",
  "neverView": "Same as President.",
  "neverEdit": "Same as President, plus role assignments unless acting as President."
 },
 "club:secretary": {
  "description": "Keeps the club's records and correspondence in order and makes sure governance obligations are met.",
  "responsibilities": "Agendas and minutes; AGM notices and elections; correspondence; affiliation paperwork; register of members; policy documents.",
  "canView": "All member names, contact details and membership status; committee documents; team lists; fixtures; policies; role assignments.",
  "canEdit": "Minutes, agendas, policies, committee documents; member contact details; membership status (e.g. life member); news and notices.",
  "canRemove": "Draft documents and notices; superseded policy versions (archived, not destroyed).",
  "neverView": "Medical details; child safety and complaint case files; detailed finance transactions; payment card or bank details.",
  "neverEdit": "Financial records; audit log; approved minutes after adoption (correct by a new version only)."
 },
 "club:treasurer": {
  "description": "Looks after the club's money: budgets, fees, banking and financial reporting.",
  "responsibilities": "Sets fees with the committee; reconciles payments; pays approved invoices and reimbursements; financial reports; audit; grant acquittals.",
  "canView": "All transactions, invoices, payments, refunds and fee status per member; budgets; sponsorship values; canteen and merchandise takings; member names and billing contacts.",
  "canEdit": "Fee schedules; invoices; payment records; refunds (with second approver over a set amount); budgets; financial reports.",
  "canRemove": "Draft invoices; unpaid duplicate invoices. Posted transactions are voided or reversed, never deleted.",
  "neverView": "Medical details; child safety and complaint case files; selection notes; full card numbers (only the payment provider holds these).",
  "neverEdit": "Audit log; posted transactions (reverse instead); their own reimbursement approval (needs another approver); member profiles beyond billing details."
 },
 "club:registrar-membership-secretary": {
  "description": "Manages who is a member, what they've registered for and whether they're eligible to play.",
  "responsibilities": "Processes registrations, transfers and clearances; checks fees paid and insurance; links parents to children; allocates players to teams with coordinators; keeps member data accurate.",
  "canView": "All member profiles, registrations, eligibility, fee status, guardian links, emergency contacts; team allocations.",
  "canEdit": "Registrations; member profiles; guardian links; eligibility and clearance status; team allocations.",
  "canRemove": "Duplicate or test member records; cancelled registrations (archived, kept for the retention period).",
  "neverView": "Medical and injury detail beyond 'has a condition' flags; child safety and complaint case files; finance beyond fee status.",
  "neverEdit": "Payments and refunds; selection; audit log; their own role or permissions."
 },
 "club:club-manager-administrator": {
  "description": "Paid or lead volunteer who runs day-to-day operations across most areas.",
  "responsibilities": "Coordinates staff and volunteers; manages bookings, comms and registrations day to day; supports committee; first point of contact.",
  "canView": "Members, teams, fixtures, rosters, comms, facilities, finance summaries, reports.",
  "canEdit": "Members, teams, fixtures, rosters, comms, facility bookings, events; invoices (not payments).",
  "canRemove": "Draft content, bookings, events, rosters they manage.",
  "neverView": "Medical detail; child safety and complaint case files; payment card or bank details.",
  "neverEdit": "Posted financial transactions; role assignments (committee approves); audit log."
 },
 "club:general-committee-member": {
  "description": "Elected member who votes on decisions and usually takes on a portfolio.",
  "responsibilities": "Attends and votes at meetings; leads a portfolio; contributes to policy and planning.",
  "canView": "Committee documents and minutes; finance summaries; team lists; fixtures; reports for their portfolio.",
  "canEdit": "Comments on committee documents; records in their portfolio only.",
  "canRemove": "Their own drafts.",
  "neverView": "Member contact details outside their portfolio; medical; child safety and complaint case files; transaction-level finance.",
  "neverEdit": "Anything outside their portfolio; settings; role assignments; audit log."
 },
 "club:fixtures-competition-coordinator": {
  "description": "Links the club to the competition: draws, grounds and results.",
  "responsibilities": "Enters teams into competitions; manages draw changes and ground bookings; submits results; notifies teams of changes and washouts.",
  "canView": "All teams, fixtures, results, ground availability; team managers' contact details.",
  "canEdit": "Fixtures, times, venues, results, ground bookings; fixture-change notices.",
  "canRemove": "Cancelled or duplicate fixtures (results kept once finalised).",
  "neverView": "Medical; finance; child safety and complaint case files; member personal details beyond team contacts.",
  "neverEdit": "Member profiles; selection; finalised results after the association locks them."
 },
 "club:communications-media-officer": {
  "description": "Runs the club's voice: website, news, email, social media and photos.",
  "responsibilities": "Publishes news, newsletters and social posts; manages photo galleries; checks photo consent before publishing; promotes sponsors.",
  "canView": "Public team lists and fixtures; news; media library; photo-consent flag per member; sponsor branding.",
  "canEdit": "News, pages, newsletters, galleries, sponsor content.",
  "canRemove": "Their posts, pages and photos; any photo where consent has been withdrawn (must remove).",
  "neverView": "Member contact details beyond the mailing list; medical; finance; child safety and complaint case files; junior members' full names with photos unless consent allows.",
  "neverEdit": "Member profiles; team lists; consent flags (members or guardians set these)."
 },
 "club:volunteer-coordinator": {
  "description": "Makes sure the club has the helpers it needs and that they're properly checked.",
  "responsibilities": "Recruits volunteers; builds duty rosters; tracks Blue Card / WWCC status; thanks and recognises volunteers.",
  "canView": "Volunteer names and contacts; rosters; Blue Card / WWCC status and expiry (not the card scan).",
  "canEdit": "Rosters and duty slots; volunteer records; reminders.",
  "canRemove": "Roster slots and draft rosters.",
  "neverView": "Medical; finance; child safety and complaint case files; Blue Card documents themselves.",
  "neverEdit": "Blue Card status (only the Child Safety Officer verifies it); member profiles; audit log."
 },
 "club:sponsorship-coordinator": {
  "description": "Finds and looks after the club's sponsors.",
  "responsibilities": "Prospects sponsors; manages agreements and renewals; delivers sponsor benefits; reports to sponsors.",
  "canView": "Sponsor records, agreements, benefits and invoice status; public team and fixture info.",
  "canEdit": "Sponsor records, agreements, benefit tracking; sponsor content for comms.",
  "canRemove": "Draft proposals; expired sponsor display content.",
  "neverView": "Member personal data (sponsors never get member lists without consent); medical; child safety files; transaction detail outside sponsorship.",
  "neverEdit": "Payments; member data; audit log."
 },
 "club:canteen-manager": {
  "description": "Runs the canteen (and bar, if licensed) safely and profitably.",
  "responsibilities": "Stock and pricing; food safety and RSA compliance; canteen and bar rosters; records takings.",
  "canView": "Canteen stock, prices, takings; canteen rosters and volunteer contacts.",
  "canEdit": "Stock, prices, takings entries, canteen rosters.",
  "canRemove": "Stock items; draft rosters; their own takings entries before reconciliation.",
  "neverView": "Member profiles; medical; finance outside the canteen; child safety files.",
  "neverEdit": "Reconciled takings (Treasurer only); member data; audit log."
 },
 "club:bar-manager-licensee": {
  "description": "Runs the canteen (and bar, if licensed) safely and profitably.",
  "responsibilities": "Stock and pricing; food safety and RSA compliance; canteen and bar rosters; records takings.",
  "canView": "Canteen stock, prices, takings; canteen rosters and volunteer contacts.",
  "canEdit": "Stock, prices, takings entries, canteen rosters.",
  "canRemove": "Stock items; draft rosters; their own takings entries before reconciliation.",
  "neverView": "Member profiles; medical; finance outside the canteen; child safety files.",
  "neverEdit": "Reconciled takings (Treasurer only); member data; audit log."
 },
 "club:equipment-officer": {
  "description": "Looks after club gear and uniforms.",
  "responsibilities": "Issues and collects equipment and uniforms; stocktake; uniform orders and sizing.",
  "canView": "Inventory; who holds what; uniform orders and sizes; team lists.",
  "canEdit": "Inventory, issue and return records, uniform orders.",
  "canRemove": "Inventory items written off; cancelled orders.",
  "neverView": "Medical; finance beyond order payment status; child safety files; member contact details beyond what's needed to return gear.",
  "neverEdit": "Payments; member profiles; audit log."
 },
 "club:uniform-kit-coordinator": {
  "description": "Looks after club gear and uniforms.",
  "responsibilities": "Issues and collects equipment and uniforms; stocktake; uniform orders and sizing.",
  "canView": "Inventory; who holds what; uniform orders and sizes; team lists.",
  "canEdit": "Inventory, issue and return records, uniform orders.",
  "canRemove": "Inventory items written off; cancelled orders.",
  "neverView": "Medical; finance beyond order payment status; child safety files; member contact details beyond what's needed to return gear.",
  "neverEdit": "Payments; member profiles; audit log."
 },
 "club:child-safety-officer": {
  "description": "The club's protector of children and first confidential contact for complaints.",
  "responsibilities": "Owns the child-safe policy; verifies Blue Cards / WWCC; receives and manages reports of concern and complaints; liaises with the association and authorities; runs safeguarding training.",
  "canView": "Child safety and complaint case files; Blue Card / WWCC records; member and guardian contacts; team lists and who coaches/manages which juniors.",
  "canEdit": "Case files; Blue Card verification status; safeguarding notices; policy documents.",
  "canRemove": "Nothing in case files (retained for legal periods); can close a case.",
  "neverView": "Finance; medical (unless directly relevant to a case and provided by the person); selection notes.",
  "neverEdit": "Audit log; payments; their own case if they are a party (must hand to another officer)."
 },
 "club:member-protection-information-officer-mpio": {
  "description": "The club's protector of children and first confidential contact for complaints.",
  "responsibilities": "Owns the child-safe policy; verifies Blue Cards / WWCC; receives and manages reports of concern and complaints; liaises with the association and authorities; runs safeguarding training.",
  "canView": "Child safety and complaint case files; Blue Card / WWCC records; member and guardian contacts; team lists and who coaches/manages which juniors.",
  "canEdit": "Case files; Blue Card verification status; safeguarding notices; policy documents.",
  "canRemove": "Nothing in case files (retained for legal periods); can close a case.",
  "neverView": "Finance; medical (unless directly relevant to a case and provided by the person); selection notes.",
  "neverEdit": "Audit log; payments; their own case if they are a party (must hand to another officer)."
 },
 "club:website-it-administrator": {
  "description": "Keeps the app and website running. A technical role, not a data owner.",
  "responsibilities": "Site configuration; user account support (password resets via the reset flow, not by setting passwords); integrations; backups; security.",
  "canView": "Site settings; user accounts and their role list; system and error logs.",
  "canEdit": "Site settings; page templates; integrations; assigning roles only as instructed by the Secretary/President.",
  "canRemove": "Disabled user accounts after the retention period; test data.",
  "neverView": "Medical; child safety and complaint case files; finance detail; member data beyond what an account fix needs; passwords (only hashes are stored).",
  "neverEdit": "Audit log; financial records; case files; their own permissions without a committee record."
 },
 "club:patron": {
  "description": "Honorary figurehead, usually a respected local person or former champion. Not a voting committee member.",
  "responsibilities": "Lends profile to the club; attends key events; supports fundraising and sponsor introductions.",
  "canView": "Club news, fixtures and public information; their own profile.",
  "canEdit": "Their own profile only.",
  "canRemove": "Nothing.",
  "neverView": "Member contact details; medical; finance; child safety files; committee documents unless invited.",
  "neverEdit": "Anything except their own profile."
 },
 "club:public-officer": {
  "description": "Legal contact person for the incorporated association, required in QLD.",
  "responsibilities": "Receives official notices; lodges annual returns and changes with the Office of Fair Trading; holds the constitution and rules.",
  "canView": "Constitution, rules, committee list, minutes, register of members (names and addresses).",
  "canEdit": "Statutory documents and lodgement records.",
  "canRemove": "Nothing (statutory records are kept).",
  "neverView": "Medical; finance transactions; child safety files; selection.",
  "neverEdit": "Minutes, member records, finance, audit log."
 },
 "club:assistant-secretary": {
  "description": "Backs up the Secretary and shares the paperwork load.",
  "responsibilities": "Takes minutes when the Secretary is away; manages correspondence and notices; maintains the document library.",
  "canView": "Committee documents and minutes; member names and contact details; team lists; fixtures.",
  "canEdit": "Draft minutes and agendas; notices; documents.",
  "canRemove": "Their own drafts.",
  "neverView": "Medical; child safety and complaint files; transaction-level finance; payment card or bank details.",
  "neverEdit": "Adopted minutes; role assignments; finance; audit log."
 },
 "club:assistant-treasurer": {
  "description": "Supports the Treasurer with day-to-day money tasks.",
  "responsibilities": "Enters receipts and expenses; chases unpaid fees; prepares reconciliations for the Treasurer to approve.",
  "canView": "Fee status, invoices, payments, expenses, canteen and merchandise takings.",
  "canEdit": "Invoices, receipts and expense entries (pending until Treasurer approves).",
  "canRemove": "Their own unapproved draft entries.",
  "neverView": "Medical; child safety files; selection; full card numbers.",
  "neverEdit": "Approved or posted transactions; their own reimbursements; budgets; audit log."
 },
 "club:grants-and-funding-officer": {
  "description": "Brings in grant money from government, councils and foundations.",
  "responsibilities": "Finds grant rounds; writes applications; tracks deadlines; manages grant reporting and acquittals with the Treasurer.",
  "canView": "Grant register; budgets and finance summaries; facility plans; membership statistics (counts, not personal data).",
  "canEdit": "Grant register, applications, acquittal reports.",
  "canRemove": "Draft applications; withdrawn applications.",
  "neverView": "Individual member data; medical; child safety files; transaction detail.",
  "neverEdit": "Finance transactions; member records; audit log."
 },
 "club:facilities-clubhouse-manager": {
  "description": "Looks after the fields, clubhouse and anything built.",
  "responsibilities": "Ground preparation and closures; maintenance and repairs; facility bookings and hire; liaises with council on leases.",
  "canView": "Facility calendar and bookings; maintenance log; fixtures (for ground use); facility volunteer rosters.",
  "canEdit": "Bookings, closures, maintenance log, facility rosters.",
  "canRemove": "Cancelled bookings; completed maintenance tasks (archived).",
  "neverView": "Member personal data beyond booking contacts; medical; finance beyond facility budget; child safety files.",
  "neverEdit": "Fixtures; finance; member records; audit log."
 },
 "club:grounds-manager-curator": {
  "description": "Looks after the fields, clubhouse and anything built.",
  "responsibilities": "Ground preparation and closures; maintenance and repairs; facility bookings and hire; liaises with council on leases.",
  "canView": "Facility calendar and bookings; maintenance log; fixtures (for ground use); facility volunteer rosters.",
  "canEdit": "Bookings, closures, maintenance log, facility rosters.",
  "canRemove": "Cancelled bookings; completed maintenance tasks (archived).",
  "neverView": "Member personal data beyond booking contacts; medical; finance beyond facility budget; child safety files.",
  "neverEdit": "Fixtures; finance; member records; audit log."
 },
 "club:events-coordinator": {
  "description": "Plans the club's social life and big events.",
  "responsibilities": "Presentation night, social functions and gala days; event budgets with the Treasurer; event volunteer rosters.",
  "canView": "Events calendar; event budgets and ticket sales; volunteer rosters for events; member names for invitations.",
  "canEdit": "Events, ticket types, event rosters, event news posts.",
  "canRemove": "Draft or cancelled events.",
  "neverView": "Medical; child safety files; member data beyond name and email; finance outside events.",
  "neverEdit": "Posted payments and refunds; member records; audit log."
 },
 "club:social-coordinator": {
  "description": "Plans the club's social life and big events.",
  "responsibilities": "Presentation night, social functions and gala days; event budgets with the Treasurer; event volunteer rosters.",
  "canView": "Events calendar; event budgets and ticket sales; volunteer rosters for events; member names for invitations.",
  "canEdit": "Events, ticket types, event rosters, event news posts.",
  "canRemove": "Draft or cancelled events.",
  "neverView": "Medical; child safety files; member data beyond name and email; finance outside events.",
  "neverEdit": "Posted payments and refunds; member records; audit log."
 },
 "club:fundraising-coordinator": {
  "description": "Raises money beyond fees and sponsorship.",
  "responsibilities": "Raffles, sausage sizzles, drives and appeals; fundraising rosters; reports results to the committee.",
  "canView": "Fundraising campaigns and results; related rosters and takings.",
  "canEdit": "Campaigns, fundraising rosters, takings entries (pending Treasurer approval).",
  "canRemove": "Draft campaigns.",
  "neverView": "Medical; child safety files; member data beyond what a campaign needs.",
  "neverEdit": "Reconciled takings; member records; audit log."
 },
 "club:merchandise-coordinator": {
  "description": "Runs the club shop.",
  "responsibilities": "Chooses range and suppliers; manages stock, pricing, orders and pickups.",
  "canView": "Merchandise catalogue, stock and orders; buyer names and order status.",
  "canEdit": "Products, prices, stock, order status.",
  "canRemove": "Discontinued products; cancelled unpaid orders.",
  "neverView": "Medical; child safety files; member data beyond order details; finance outside merchandise.",
  "neverEdit": "Payments and refunds (Treasurer); member records; audit log."
 },
 "club:risk-whs-officer": {
  "description": "Keeps the club safe and compliant (not child safety, which is the Child Safety Officer's).",
  "responsibilities": "Risk register; safety audits of grounds and equipment; incident register for injuries and near misses; safety policies; insurance claims support.",
  "canView": "Risk register; incident register (non-child-safety); facility and equipment condition; policies.",
  "canEdit": "Risk register, safety audits, incident follow-ups, policies.",
  "canRemove": "Nothing (incident and risk records are kept).",
  "neverView": "Child safety and complaint case files; medical detail beyond the incident; finance.",
  "neverEdit": "Submitted incident reports (add follow-ups instead); member records; audit log."
 },
 "club:inclusion-officer": {
  "description": "Helps make the club welcoming for everyone.",
  "responsibilities": "Inclusion policy; programs for women and girls, all-abilities, First Nations and multicultural members; advises on accessibility.",
  "canView": "Program participation counts; inclusion-related program lists; policies.",
  "canEdit": "Inclusion policy, program pages and news.",
  "canRemove": "Their own drafts.",
  "neverView": "Individual medical or disability details; child safety files; finance.",
  "neverEdit": "Member records; team lists; audit log."
 },
 "club:club-historian": {
  "description": "Keeper of the club's history and milestones.",
  "responsibilities": "Games-played and milestone records; honour boards; life member and premiership records; archives.",
  "canView": "Member names, join dates, games played and stats; past results; archives.",
  "canEdit": "Milestones, honour boards, historical records, history news posts.",
  "canRemove": "Duplicate or incorrect historical entries (with a note).",
  "neverView": "Contact details; medical; finance; child safety files.",
  "neverEdit": "Current-season results; member profiles; audit log."
 },
 "club:records-keeper-statistician": {
  "description": "Keeper of the club's history and milestones.",
  "responsibilities": "Games-played and milestone records; honour boards; life member and premiership records; archives.",
  "canView": "Member names, join dates, games played and stats; past results; archives.",
  "canEdit": "Milestones, honour boards, historical records, history news posts.",
  "canRemove": "Duplicate or incorrect historical entries (with a note).",
  "neverView": "Contact details; medical; finance; child safety files.",
  "neverEdit": "Current-season results; member profiles; audit log."
 },
 "club:returning-officer": {
  "description": "Independent person who runs committee elections at the AGM.",
  "responsibilities": "Calls and receives nominations; checks eligibility; runs and counts the vote; declares results.",
  "canView": "Financial member list (eligible voters); nominations; election results. Access only during the election period.",
  "canEdit": "Nominations, ballots, results.",
  "canRemove": "Invalid nominations (with reason recorded).",
  "neverView": "Medical; finance beyond financial-member status; child safety files.",
  "neverEdit": "Member records; role assignments (Secretary does this after results); audit log."
 },
 "club:director-of-coaching": {
  "description": "Sets how the club coaches and looks after all coaches.",
  "responsibilities": "Appoints and mentors coaches; sets coaching curriculum; oversees player development and grading across teams; resolves coach-related issues.",
  "canView": "All teams, players, availability, selection, training plans, coach records and accreditation; injury status (available / not, not detail).",
  "canEdit": "Team structures; coach assignments (with committee approval); training plans; grading notes.",
  "canRemove": "Training plans and drafts; ending a coach's team assignment.",
  "neverView": "Medical detail; finance; child safety and complaint case files; member contact details outside teams.",
  "neverEdit": "Payments; registrations; audit log; Blue Card status."
 },
 "club:junior-coordinator": {
  "description": "Runs the junior program and is the main contact for junior parents.",
  "responsibilities": "Allocates junior players to teams; supports junior coaches and managers; parent communication; makes sure every junior team has Blue Card-verified adults.",
  "canView": "Junior members, guardians and contacts; junior teams; fixtures; availability; Blue Card status of junior team staff.",
  "canEdit": "Junior team lists and allocations; junior comms; junior rosters.",
  "canRemove": "Draft junior teams and notices.",
  "neverView": "Medical detail; finance; child safety case files (they report concerns, they don't see files).",
  "neverEdit": "Registrations; payments; Blue Card status; audit log."
 },
 "club:head-coach": {
  "description": "Leads a team's training and match-day decisions.",
  "responsibilities": "Plans and runs training; picks the team (or with selectors); tactics; player development; team messages; reports concerns.",
  "canView": "Their team's players, contact details for players/guardians, availability, selection, training plans, fixtures; injury and medical-alert info for their team only (e.g. asthma, allergies, current injury status).",
  "canEdit": "Selection and team sheets; training plans and attendance; team messages; player development notes for their team.",
  "canRemove": "Training sessions and plans they created; team messages they sent.",
  "neverView": "Other teams' player details; finance (including who has or hasn't paid); full medical history; child safety and complaint case files; other members' addresses beyond their team.",
  "neverEdit": "Registrations; player profiles; medical records; results once locked; payments."
 },
 "club:assistant-coach": {
  "description": "Supports the head coach at training and games.",
  "responsibilities": "Runs drills and groups; helps on match day; records attendance; steps in for the head coach.",
  "canView": "Their team's players, availability, training plans, fixtures; medical alerts for their team.",
  "canEdit": "Training attendance; training plans (if allowed by head coach); team messages.",
  "canRemove": "Their own drafts.",
  "neverView": "Same as Head Coach, plus selection notes.",
  "neverEdit": "Selection (unless acting head coach); registrations; profiles; medical; payments."
 },
 "club:team-manager": {
  "description": "The team's organiser, so the coach can coach.",
  "responsibilities": "Collects availability; prepares team sheets; game-day logistics; team duty rosters (scoring, canteen); parent communication; records injuries and incidents at games.",
  "canView": "Their team's players, guardian contacts, availability, fixtures, team sheets, duty rosters; medical alerts and emergency contacts for their team.",
  "canEdit": "Availability; team sheets; team duty rosters; team messages; injury and incident reports (new entries).",
  "canRemove": "Duty roster slots and team messages they created.",
  "neverView": "Other teams' details; finance; full medical history; child safety case files; selection notes (unless coach shares).",
  "neverEdit": "Selection decisions; player profiles; submitted injury/incident reports (add a correction instead); payments."
 },
 "club:sports-trainer-first-aider": {
  "description": "Looks after player health at training and games.",
  "responsibilities": "First aid; records injuries; manages concussion checks and return-to-play status; keeps the first aid kit stocked.",
  "canView": "Medical conditions, allergies, emergency contacts and injury history for players they cover; fixtures; team lists.",
  "canEdit": "Injury records; return-to-play status; first aid incident reports.",
  "canRemove": "Nothing medical (records are kept; mistakes are corrected with a new entry).",
  "neverView": "Finance; selection notes; child safety case files; medical records of players outside teams they cover.",
  "neverEdit": "Selection; profiles; finance; return-to-play clearance needing a doctor's sign-off."
 },
 "club:selector": {
  "description": "Helps decide who plays in which team or grade.",
  "responsibilities": "Watches players; attends selection meetings; records selection decisions and reasons.",
  "canView": "Players eligible for teams they select; availability; injury status (available / not); performance stats; selection notes.",
  "canEdit": "Selection notes and squad lists for teams they select.",
  "canRemove": "Their own draft squads.",
  "neverView": "Medical detail; finance; contact details beyond name; child safety files.",
  "neverEdit": "Team lists after publication (coach/team manager); profiles; medical."
 },
 "club:captain-vice-captain": {
  "description": "On-field leader and voice of the players.",
  "responsibilities": "Leads on field; tosses and match-day decisions; helps the coach with team culture and messages.",
  "canView": "Their team list, fixtures, published team sheets, team messages.",
  "canEdit": "Team chat messages.",
  "canRemove": "Their own messages.",
  "neverView": "Teammates' contact details (unless shared), medical, finance, selection notes, other members' data.",
  "neverEdit": "Team sheets, selection, anything outside their own profile and messages."
 },
 "club:scorer": {
  "description": "Keeps the official score and stats.",
  "responsibilities": "Records scores and stats for assigned games; submits results; maintains player milestones.",
  "canView": "Fixtures; team lists and team sheets for assigned games; stats history.",
  "canEdit": "Scores and stats for assigned games until results are locked.",
  "canRemove": "Their own unsubmitted score entries.",
  "neverView": "Contact details; medical; finance; child safety files.",
  "neverEdit": "Locked results; team sheets; profiles."
 },
 "club:club-umpire-referee": {
  "description": "Officiates club-supplied games.",
  "responsibilities": "Accepts appointments; officiates; submits match reports and incident or send-off reports.",
  "canView": "Their appointments; fixtures; team sheets for those games.",
  "canEdit": "Their availability; match and incident reports for appointed games.",
  "canRemove": "Their own unsubmitted reports.",
  "neverView": "Member contact details; medical; finance; child safety case files; other officials' assessments.",
  "neverEdit": "Results after submission; reports after submission (add a correction instead); profiles."
 },
 "club:player": {
  "description": "A registered playing member. Owns their own information.",
  "responsibilities": "Keeps their profile current; gives availability; accepts team and selection notices; pays fees; follows code of conduct.",
  "canView": "Own profile, registrations, payments and invoices; their teams, fixtures, published team sheets; club news; public info for all teams.",
  "canEdit": "Own contact details, emergency contacts, medical info and consents; availability; acceptances.",
  "canRemove": "Own unsent messages; can withdraw photo consent; can request account deletion (handled by Registrar).",
  "neverView": "Other members' contact details, medical, finance; selection notes; incident and complaint files (except their own case status); admin settings.",
  "neverEdit": "Their own registration status, fee status, team allocation, selection; anything belonging to other members."
 },
 "club:parent-guardian": {
  "description": "Adult responsible for a junior player. Acts for the child.",
  "responsibilities": "Registers and pays for the child; keeps medical and emergency info current; gives availability and consents; does duty roster shifts.",
  "canView": "Own profile plus everything a player sees for each linked child.",
  "canEdit": "Own profile; each linked child's contact, medical, emergency and consent details; availability; acceptances; roster swaps.",
  "canRemove": "Same as player, for themselves and linked children.",
  "neverView": "Other children's details (including teammates' contacts unless shared by the team manager); selection notes; finance of others; case files.",
  "neverEdit": "Child's registration status, team allocation, selection; guardian links (Registrar verifies); other members' data."
 }
};
