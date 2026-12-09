// lib/payments/paidServices.ts — paying people for work that isn't a match: coaching, a tournament shift, first aid,
// scoring a carnival. A club or association records the service; it shows on the person's My pay like any match.

export type ServiceStatus = "pending" | "approved" | "paid" | "cancelled";
export const SERVICE_KINDS = ["coaching", "tournament duty", "first aid", "scoring", "administration", "other"] as const;
const NEXT: Record<ServiceStatus, ServiceStatus[]> = { pending: ["approved", "cancelled"], approved: ["paid", "cancelled"], paid: [], cancelled: [] };
export const canMoveService = (from: ServiceStatus, to: ServiceStatus): boolean => NEXT[from]?.includes(to) ?? false;

export interface ServiceInput { payeePersonId: string; kind: string; description: string; amountCents: number; serviceDate: string }
export function validService(raw: Record<string, unknown>): { ok: true; value: ServiceInput } | { ok: false; error: string } {
  const payeePersonId = String(raw.payeePersonId ?? "").trim().slice(0, 60);
  const description = String(raw.description ?? "").trim().slice(0, 160);
  const kind = String(raw.kind ?? "other").trim().toLowerCase();
  const amountCents = Math.round(Number(raw.amountCents));
  const serviceDate = String(raw.serviceDate ?? "").trim();
  if (!payeePersonId) return { ok: false, error: "Choose who did the work (their member id)." };
  if (!description) return { ok: false, error: "Describe the work, for example Under 12s coaching, term 4." };
  if (!(SERVICE_KINDS as readonly string[]).includes(kind)) return { ok: false, error: "Choose a type of service." };
  if (!Number.isFinite(amountCents) || amountCents <= 0 || amountCents > 5_000_000) return { ok: false, error: "Enter an amount above $0." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(serviceDate) || Number.isNaN(Date.parse(serviceDate))) return { ok: false, error: "Enter the date of the work." };
  return { ok: true, value: { payeePersonId, kind, description, amountCents, serviceDate } };
}
