// lib/announcements/templates.ts
// Message templates: ready-made wording, with the audience it usually goes to. Starters ship with the app; clubs and
// associations can save their own. Pure.
import { z } from "zod";

export const MESSAGE_TEMPLATES = "message_templates";

export interface MessageTemplate { templateId: string; name: string; title: string; body: string; roles: string[]; unfinancialOnly: boolean; starter?: boolean }

export const STARTERS: MessageTemplate[] = [
  { templateId: "starter-unfinancial", name: "Unfinancial reminder", title: "Your registration fees are due", body: "Our records show your registration isn't finalised for this season. Please pay your fees as soon as you can so you are covered to play. If you've already paid, thank you. If you need a payment plan or are having difficulty, please contact the club.", roles: [], unfinancialOnly: true, starter: true },
  { templateId: "starter-coaches", name: "Coaches: pre-season", title: "Pre-season information for coaches", body: "Pre-season is almost here. Please check your squad list, confirm your training times and venue, and make sure your credentials are current before the first game.", roles: ["coach", "manager"], unfinancialOnly: false, starter: true },
  { templateId: "starter-umpires", name: "Umpires: appointments out", title: "Umpire appointments are out", body: "Appointments for the coming round have been published. Please open My umpiring to accept or decline, and check the match details for time and venue.", roles: ["umpire"], unfinancialOnly: false, starter: true },
  { templateId: "starter-volunteers", name: "Volunteers: thank you and next shifts", title: "Thank you, and shifts coming up", body: "Thank you to everyone who helped out this round. We still need people for the next few weeks. Open My shifts to sign up, or to release a shift you can't make.", roles: ["volunteer"], unfinancialOnly: false, starter: true },
  { templateId: "starter-weather", name: "Weather: ground closed", title: "Ground closed due to weather", body: "Because of the weather, the ground is closed today. Please check the match centre for updates on your game before you travel.", roles: [], unfinancialOnly: false, starter: true },
];

export const TemplateInput = z.object({
  name: z.string().trim().min(2, "Give the template a name").max(60),
  title: z.string().trim().min(1, "A template needs a headline").max(120),
  body: z.string().trim().min(1, "A template needs a message").max(2000),
  roles: z.array(z.string().trim().max(60)).max(20).default([]),
  unfinancialOnly: z.boolean().default(false),
});
