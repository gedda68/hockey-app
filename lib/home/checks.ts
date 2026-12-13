// lib/home/checks.ts — things a person should sort out for themselves: a blue card that is missing, pending or running out (only if their roles need one)
// and a membership that is not paid up for the season. Pure.
import { blueCardStatus, requiresBlueCard } from "@/lib/members/blueCard";
import { memberIsFinancial } from "@/lib/teams/financialCheck";

export interface Check { key: string; level: "urgent" | "soon"; title: string; detail: string; href: string }
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function memberChecks(member: Doc | null | undefined, opts: { hasRegistration: boolean; now?: Date }): Check[] {
  if (!member) return [];
  const now = opts.now ?? new Date();
  const out: Check[] = [];
  if (requiresBlueCard(member, now)) {
    const s = blueCardStatus(member.blueCard, now);
    if (s.state === "expired" || s.state === "missing" || s.state === "blocked") out.push({ key: "blue-card", level: "urgent", title: s.state === "missing" ? "Your blue card isn't recorded" : s.state === "blocked" ? `Your blue card is ${s.label.toLowerCase()}` : "Your blue card has expired", detail: "You need a valid blue card to hold your role. Update it on your profile.", href: "/admin/my-profile" });
    else if (s.state === "pending") out.push({ key: "blue-card", level: "soon", title: "Your blue card application is pending", detail: "It will be checked once it is issued.", href: "/admin/my-profile" });
    else if (s.state === "expiring") out.push({ key: "blue-card", level: "soon", title: `Your blue card expires in ${s.daysLeft} ${s.daysLeft === 1 ? "day" : "days"}`, detail: "Renew it and update your profile.", href: "/admin/my-profile" });
  }
  const year = now.getFullYear();
  if (!opts.hasRegistration && !memberIsFinancial(member, year)) out.push({ key: "membership", level: "soon", title: `Your ${year} membership isn't paid`, detail: "You can't be named for a match until it is.", href: "/admin/my-fees" });
  return out;
}
