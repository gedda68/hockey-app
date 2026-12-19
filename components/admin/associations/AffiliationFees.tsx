"use client";

import { askConfirm, askText } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Invoice { invoiceId: string; clubName: string; billedType?: "club" | "association"; year: number; dueDate: string; description: string; baseCents: number; amountCents: number; surchargePct: number; status: string; paidDate: string | null }
type Rates = { juniorCents: number; seniorCents: number; mastersCents: number };
interface Data { enabled: boolean; fees: Rates; associationFees: Rates; ownAssociationRates: boolean; roleFees: Record<string, number>; roleKinds: { kind: string; label: string }[]; invoices: Invoice[] }
const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const toCents = (v: string) => Math.round(Number(v || 0) * 100);

export default function AffiliationFees({ associationId }: { associationId: string }) {
  const base = `/api/admin/associations/${encodeURIComponent(associationId)}/affiliation`;
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState({ enabled: false, junior: "0", senior: "0", masters: "0" });
  const [assoc, setAssoc] = useState({ same: true, junior: "0", senior: "0", masters: "0" });
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [year, setYear] = useState(new Date().getFullYear());
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch(base).then((r) => (r.ok ? r.json() : null)).then((d: Data | null) => {
      if (!d) return;
      setData(d);
      setForm({ enabled: d.enabled, junior: String(d.fees.juniorCents / 100), senior: String(d.fees.seniorCents / 100), masters: String(d.fees.mastersCents / 100) });
      setAssoc({ same: !d.ownAssociationRates, junior: String(d.associationFees.juniorCents / 100), senior: String(d.associationFees.seniorCents / 100), masters: String(d.associationFees.mastersCents / 100) });
      setRoles(Object.fromEntries(d.roleKinds.map((k) => [k.kind, String((d.roleFees[`${k.kind}Cents`] ?? 2000) / 100)])));
    }).catch(() => undefined);
  }, [base]);
  useEffect(load, [load]);

  async function post(path: string, body: unknown, ok: string) {
    const r = await fetch(`${base}${path}`, { method: path ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { error?: string; created?: unknown[]; skipped?: unknown[] } | null;
    if (r?.ok) toast.success(path === "/generate" ? `${ok}: ${j?.created?.length ?? 0} raised, ${j?.skipped?.length ?? 0} already had one` : ok); else toast.error(j?.error ?? "That didn’t work");
    load();
  }
  const save = async () => {
    setBusy("save");
    await post("", {
      enabled: form.enabled, juniorCents: toCents(form.junior), seniorCents: toCents(form.senior), mastersCents: toCents(form.masters),
      ...(assoc.same ? {} : { associationFees: { juniorCents: toCents(assoc.junior), seniorCents: toCents(assoc.senior), mastersCents: toCents(assoc.masters) } }),
      roleFees: Object.fromEntries((data?.roleKinds ?? []).map((k) => [`${k.kind}Cents`, toCents(roles[k.kind] ?? "20")])),
    }, "Fees saved");
    setBusy("");
  };
  const generate = async () => { if (!(await askConfirm(`Raise the ${year} affiliation invoice for every club under you that doesn’t have one? Each club is told by email and in the app.`))) return; setBusy("gen"); await post("/generate", { year }, "Invoices raised"); setBusy(""); };
  const generateAssoc = async () => { if (!(await askConfirm(`Raise the ${year} affiliation invoice for every association directly below you that doesn’t have one? It is worked out on registered players only, and each association is told by email and in the app.`))) return; setBusy("genA"); await post("/generate", { year, target: "associations" }, "Invoices raised"); setBusy(""); };
  const settle = async (i: Invoice, action: "paid" | "waived") => {
    const note = action === "waived" ? (await askText("Reason for waiving this fee")) ?? "" : "";
    if (action === "waived" && !note.trim()) return;
    setBusy(i.invoiceId); await post("/settle", { invoiceId: i.invoiceId, action, note }, action === "paid" ? "Marked paid" : "Waived"); setBusy("");
  };

  if (!data) return <p className="text-sm font-semibold text-slate-500">Loading…</p>;
  const field = (k: "junior" | "senior" | "masters", label: string, hint: string) => (
    <label className="grid gap-1 text-sm font-black text-[var(--brand-ink,#06054e)]">{label}<span className="text-xs font-semibold text-slate-500">{hint}</span>
      <input type="number" min="0" step="0.01" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="rounded-xl border-2 border-slate-200 px-3 py-2 font-bold" />
    </label>
  );
  return (
    <div className="grid max-w-4xl gap-6">
      <section className="rounded-2xl border-2 border-slate-200 p-5">
        <label className="flex items-center gap-3 font-black text-[var(--brand-ink,#06054e)]"><input type="checkbox" className="h-5 w-5" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />Charge clubs a yearly affiliation fee per member</label>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {field("junior", "Junior (under 18)", "per member, age on 31 December")}
          {field("senior", "Senior (18 to 60)", "per member")}
          {field("masters", "Masters (over 60)", "per member")}
        </div>
        <div className="mt-6 border-t-2 border-slate-100 pt-4">
          <h3 className="font-black text-[var(--brand-ink,#06054e)]">Associations below you</h3>
          <label className="mt-2 flex items-center gap-3 text-sm font-bold text-slate-700"><input type="checkbox" className="h-5 w-5" checked={assoc.same} onChange={(e) => setAssoc({ ...assoc, same: e.target.checked })} />Charge them the same rates as clubs</label>
          {!assoc.same && (
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              {(["junior", "senior", "masters"] as const).map((k) => (
                <label key={k} className="grid gap-1 text-sm font-black capitalize text-[var(--brand-ink,#06054e)]">{k}<span className="text-xs font-semibold normal-case text-slate-500">per registered player</span>
                  <input type="number" min="0" step="0.01" value={assoc[k]} onChange={(e) => setAssoc({ ...assoc, [k]: e.target.value })} className="rounded-xl border-2 border-slate-200 px-3 py-2 font-bold" />
                </label>
              ))}
            </div>
          )}
          <h4 className="mt-4 text-sm font-black text-[var(--brand-ink,#06054e)]">Other registered roles, per person (not charged to clubs)</h4>
          <div className="mt-2 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {(data?.roleKinds ?? []).map((k) => (
              <label key={k.kind} className="grid gap-1 text-sm font-black text-[var(--brand-ink,#06054e)]">{k.label}
                <input type="number" min="0" step="0.01" value={roles[k.kind] ?? "20"} onChange={(e) => setRoles({ ...roles, [k.kind]: e.target.value })} className="rounded-xl border-2 border-slate-200 px-3 py-2 font-bold" />
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs font-semibold text-slate-500">Someone who also plays is charged as a player, not for their other roles.</p>
        </div>
        <p className="mt-3 text-sm font-semibold text-slate-600">Due 30 June each year. Reminders go to the club 30 and 7 days before and 7 days after. Paid after the due date adds 5%, or 10% once it is more than 7 days late. Clubs are charged for their active members. Associations below you are charged for registered players at the rates above, plus a flat fee for each registered coach, manager, physio, umpire and technical official (volunteers and club-only members are not charged). Anyone with no date of birth counts as a senior.</p>
        <button disabled={busy === "save"} onClick={save} className="mt-4 rounded-xl bg-[var(--brand-ink,#06054e)] px-5 py-3 text-sm font-black uppercase text-white disabled:opacity-40">Save fees</button>
      </section>
      <section className="rounded-2xl border-2 border-slate-200 p-5">
        <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Raise invoices</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} className="w-28 rounded-xl border-2 border-slate-200 px-3 py-2 font-bold" aria-label="Year" />
          <button disabled={!data.enabled || busy === "gen"} onClick={generate} className="rounded-xl bg-[var(--brand-ink,#06054e)] px-5 py-3 text-sm font-black uppercase text-white disabled:opacity-40">Raise for every club</button>
          <button disabled={!data.enabled || busy === "genA"} onClick={generateAssoc} className="rounded-xl border-2 border-[var(--brand-ink,#06054e)] px-5 py-3 text-sm font-black uppercase text-[var(--brand-ink,#06054e)] disabled:opacity-40">Raise for associations below</button>
        </div>
        {!data.enabled && <p className="mt-2 text-sm font-semibold text-slate-500">Turn the fee on and save it first.</p>}
      </section>
      <section className="rounded-2xl border-2 border-slate-200 p-5">
        <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Invoices</h2>
        {data.invoices.length === 0 && <p className="mt-2 text-sm font-semibold text-slate-600">None yet.</p>}
        <ul className="mt-3 grid gap-3">
          {data.invoices.map((i) => (
            <li key={i.invoiceId} className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-slate-200 p-3 text-sm font-semibold text-slate-700">
              <span className="font-black text-[var(--brand-ink,#06054e)]">{i.clubName}</span>
              <span>{i.description}</span>
              <span>{money(i.amountCents)}{i.surchargePct ? ` (incl. ${i.surchargePct}% late)` : ""} · due {i.dueDate}</span>
              <span className="uppercase">{i.status}{i.paidDate ? ` ${i.paidDate}` : ""}</span>
              {i.status === "issued" && (<>
                <button disabled={busy === i.invoiceId} onClick={() => settle(i, "paid")} className="rounded-lg border-2 border-slate-300 px-3 py-1 font-black text-[var(--brand-ink,#06054e)]">Mark paid</button>
                <button disabled={busy === i.invoiceId} onClick={() => settle(i, "waived")} className="rounded-lg border-2 border-slate-300 px-3 py-1 font-black text-slate-600">Waive</button>
              </>)}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
