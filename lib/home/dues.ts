// lib/home/dues.ts — what a person has coming up to pay: unpaid charges with the day they fall due, and the next instalment on a payment
// plan. Charges already on a plan are not listed twice. Pure; amounts in cents, days YYYY-MM-DD in the playing zone.
import { dueDateOf, dayOf } from "@/lib/fees/overdue";
import { daysBetween } from "@/lib/fees/plans";

export interface DuePayment { paymentId: string; amountCents: number; status: string; createdAt: string; dueDate?: string | null; onPlanId?: string | null; label?: string }
export interface DuePlan { planId: string; status: string; instalments: { n: number; dueDate: string; amountCents: number; status: string }[] }
export interface DueRow { key: string; label: string; dueDate: string; amountCents: number; /** Negative when overdue. */ inDays: number; overdue: boolean; kind: "charge" | "instalment" }
export interface DuesView { rows: DueRow[]; overdueCents: number; nextSevenDaysCents: number; totalCents: number }

export function upcomingDues(payments: DuePayment[], plans: DuePlan[], today: string, dueDays: number, limit = 8): DuesView {
  const rows: DueRow[] = [];
  for (const p of payments) {
    if (p.status !== "pending" || p.onPlanId) continue;
    const due = dueDateOf({ createdAt: p.createdAt, dueDate: p.dueDate }, dueDays);
    const inDays = daysBetween(today, due);
    rows.push({ key: `pay:${p.paymentId}`, label: p.label || "Fees", dueDate: due, amountCents: p.amountCents, inDays, overdue: inDays < 0, kind: "charge" });
  }
  for (const pl of plans) {
    if (pl.status !== "active") continue;
    for (const i of pl.instalments) {
      if (i.status === "paid") continue;
      const inDays = daysBetween(today, i.dueDate);
      rows.push({ key: `plan:${pl.planId}:${i.n}`, label: `Payment plan, instalment ${i.n} of ${pl.instalments.length}`, dueDate: i.dueDate, amountCents: i.amountCents, inDays, overdue: inDays < 0, kind: "instalment" });
    }
  }
  rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.key.localeCompare(b.key));
  const sum = (f: (r: DueRow) => boolean) => rows.filter(f).reduce((s, r) => s + r.amountCents, 0);
  return { rows: rows.slice(0, limit), overdueCents: sum((r) => r.overdue), nextSevenDaysCents: sum((r) => !r.overdue && r.inDays <= 7), totalCents: sum(() => true) };
}
export { dayOf };
