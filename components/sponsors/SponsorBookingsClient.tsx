"use client";

// Sponsor bookings: who is booked, for which dates and where, the shows agreed, and how many have been delivered so far.

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { PACE_LABELS, PLACEMENTS, PLACEMENT_LABELS, type Booking, type Delivery, type Placement } from "@/lib/sponsors/bookings";

type Row = Booking & { delivery: Delivery };
type Data = { org: { name: string; type: string; id: string }; today: string; bookings: Row[] };
type Form = { bookingId?: string; partnerName: string; partnerUrl: string; startDate: string; endDate: string; placement: Placement; agreed: string; fee: string; contactEmail: string; notes: string; controlsDisplay: boolean; emailSponsor: boolean };

const blank = (today: string): Form => ({ partnerName: "", partnerUrl: "", startDate: today, endDate: today, placement: "both", agreed: "", fee: "", contactEmail: "", notes: "", controlsDisplay: true, emailSponsor: true });
const n = (v: number) => v.toLocaleString("en-AU");
const PACE_TONE: Record<string, string> = { met: "bg-emerald-100 text-emerald-800", ahead: "bg-emerald-100 text-emerald-800", on_track: "bg-sky-100 text-sky-800", behind: "bg-red-100 text-red-700", not_started: "bg-slate-100 text-slate-600", no_target: "bg-slate-100 text-slate-600" };
const STATE_LABEL: Record<string, string> = { upcoming: "Starts soon", running: "Running", ended: "Ended", cancelled: "Cancelled" };

export default function SponsorBookingsClient({ scopeType, scopeId }: { scopeType?: "club" | "association"; scopeId?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);

  const qs = useCallback((extra: Record<string, string> = {}) => {
    const q = new URLSearchParams(extra);
    if (scopeType) q.set("scopeType", scopeType);
    if (scopeId) q.set("scopeId", scopeId);
    return q.toString();
  }, [scopeType, scopeId]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/sponsor-bookings?${qs()}`, { credentials: "include", cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) { setData(d); setError(""); } else setError(d?.error || "Couldn't load the bookings");
  }, [qs]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const edit = (b: Row) => setForm({ bookingId: b.bookingId, partnerName: b.partnerName, partnerUrl: b.partnerUrl ?? "", startDate: b.startDate, endDate: b.endDate, placement: b.placement, agreed: b.agreedImpressions ? String(b.agreedImpressions) : "", fee: b.feeCents ? String(b.feeCents / 100) : "", contactEmail: b.contactEmail ?? "", notes: b.notes ?? "", controlsDisplay: b.controlsDisplay === true, emailSponsor: b.emailSponsor !== false });

  const save = async () => {
    if (!form) return;
    setSaving(true);
    const body = {
      bookingId: form.bookingId, partnerName: form.partnerName, partnerUrl: form.partnerUrl, startDate: form.startDate, endDate: form.endDate, placement: form.placement,
      ...(form.agreed.trim() ? { agreedImpressions: Math.round(Number(form.agreed)) } : {}),
      ...(form.fee.trim() ? { feeDollars: Number(form.fee) } : {}),
      contactEmail: form.contactEmail, notes: form.notes, controlsDisplay: form.controlsDisplay, emailSponsor: form.emailSponsor,
    };
    const r = await fetch(`/api/admin/sponsor-bookings?${qs()}`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setSaving(false);
    if (r?.ok) { toast.success("Booking saved"); setForm(null); await load(); } else toast.error(d?.error || "Couldn't save");
  };

  const cancel = async (b: Row) => {
    if (!(await askConfirm(`Cancel the booking for ${b.partnerName}? What was delivered is kept.`))) return;
    const r = await fetch(`/api/admin/sponsor-bookings?${qs({ bookingId: b.bookingId })}`, { method: "DELETE", credentials: "include" }).catch(() => null);
    if (r?.ok) { toast.success("Booking cancelled"); await load(); } else toast.error("Couldn't cancel");
  };

  const input = "mt-1 block w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm";
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  if (error) return <p className="m-6 rounded-2xl bg-white p-6 text-center text-sm font-semibold text-slate-500">{error}</p>;
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div>;

  const shown = data.bookings.filter((b) => showCancelled || b.delivery.state !== "cancelled");

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Sponsor bookings</h1>
          <p className="text-sm text-slate-600">{data.org.name}: who is booked, for when and where, and how much has been delivered. Shows are counted from the sponsor bar, so a sponsor must also be listed on your website settings to be shown.</p>
        </div>
        <button type="button" onClick={() => setForm(blank(data.today))} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2.5 text-sm font-black text-white">New booking</button>
      </div>

      {form && (
        <div className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-4">
          <h2 className="text-lg font-black text-slate-900">{form.bookingId ? "Edit booking" : "New booking"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-600">Sponsor name<input value={form.partnerName} onChange={set("partnerName")} className={input} /></label>
            <label className="text-xs font-bold text-slate-600">Sponsor website (as listed on your sponsor bar)<input value={form.partnerUrl} onChange={set("partnerUrl")} placeholder="https://" className={input} /></label>
            <label className="text-xs font-bold text-slate-600">Starts<input type="date" value={form.startDate} onChange={set("startDate")} className={input} /></label>
            <label className="text-xs font-bold text-slate-600">Ends<input type="date" value={form.endDate} min={form.startDate} onChange={set("endDate")} className={input} /></label>
            <label className="text-xs font-bold text-slate-600">Where it appears
              <select value={form.placement} onChange={set("placement")} className={input}>{PLACEMENTS.map((p) => <option key={p} value={p}>{PLACEMENT_LABELS[p]}</option>)}</select>
            </label>
            <label className="text-xs font-bold text-slate-600">Agreed number of shows (optional)<input type="number" min={0} value={form.agreed} onChange={set("agreed")} className={input} /></label>
            <label className="text-xs font-bold text-slate-600">Fee in dollars (optional)<input type="number" min={0} step="0.01" value={form.fee} onChange={set("fee")} className={input} /></label>
            <label className="text-xs font-bold text-slate-600">Sponsor contact email (optional)<input type="email" value={form.contactEmail} onChange={set("contactEmail")} className={input} /></label>
          </div>
          <label className="block text-xs font-bold text-slate-600">Notes<textarea value={form.notes} onChange={set("notes")} rows={2} maxLength={500} className={input} /></label>
          <label className="flex items-start gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" className="mt-1" checked={form.controlsDisplay} onChange={(e) => setForm((f) => (f ? { ...f, controlsDisplay: e.target.checked } : f))} /> <span>Show this sponsor only during these dates, and only in the places above. Outside them it is hidden. Cancelling the booking puts the sponsor back to showing all the time, so remove them from your sponsor list if they should go.</span></label>
          <label className="flex items-start gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" className="mt-1" checked={form.emailSponsor} onChange={(e) => setForm((f) => (f ? { ...f, emailSponsor: e.target.checked } : f))} /> <span>Email the sponsor&apos;s contact when this booking is about to end (the contact email above). Your own administrators are always emailed.</span></label>
          <p className="text-xs text-slate-500">The name and website must match how the sponsor is listed on your sponsor bar, so the shows are counted against this booking.</p>
          <div className="flex gap-2">
            <button type="button" disabled={saving} onClick={save} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black text-white disabled:opacity-50">{saving ? "Saving…" : "Save booking"}</button>
            <button type="button" onClick={() => setForm(null)} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700">Close</button>
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="rounded-2xl bg-white p-8 text-center text-sm font-semibold text-slate-500">No bookings yet. Add one when a sponsor agrees to a period.</p>
      ) : (
        <ul className="space-y-3">
          {shown.map((b) => {
            const d = b.delivery;
            return (
              <li key={b.bookingId} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-black text-slate-900">{b.partnerName}</p>
                    <p className="text-xs text-slate-600">{b.startDate} to {b.endDate} · {PLACEMENT_LABELS[b.placement]}{b.controlsDisplay ? " · shown only on these dates" : ""}{b.feeCents ? ` · $${(b.feeCents / 100).toLocaleString("en-AU", { minimumFractionDigits: 2 })}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-700">{STATE_LABEL[d.state]}{d.daysLeft !== null ? `, ${d.daysLeft} day${d.daysLeft === 1 ? "" : "s"} left` : ""}</span>
                    {d.state !== "cancelled" && <span className={`rounded-full px-2.5 py-1 text-xs font-black ${PACE_TONE[d.pace]}`}>{PACE_LABELS[d.pace]}</span>}
                  </div>
                </div>
                <div className="mt-3">
                  <div className="flex justify-between text-xs font-bold text-slate-600">
                    <span>{n(d.impressions)} shown{d.agreed ? ` of ${n(d.agreed)} agreed` : ""} · {n(d.clicks)} clicks</span>
                    {d.percent !== null && <span>{d.percent}%</span>}
                  </div>
                  {d.agreed ? (
                    <div className="relative mt-1 h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${d.percent}% of the agreed shows delivered`}>
                      <div className="h-full rounded-full bg-[var(--brand-frame,#06054e)]" style={{ width: `${Math.min(100, d.percent ?? 0)}%` }} />
                      {d.expected !== null && d.state === "running" && <div className="absolute top-0 h-full w-0.5 bg-amber-500" title="Where an even spread would be today" style={{ left: `${Math.min(100, Math.round((d.expected / d.agreed) * 100))}%` }} />}
                    </div>
                  ) : null}
                </div>
                {b.notes && <p className="mt-2 text-xs text-slate-600">{b.notes}</p>}
                {d.state !== "cancelled" && (
                  <div className="mt-3 flex gap-2 print:hidden">
                    <a href={`/api/admin/sponsor-bookings?${qs({ format: "html", bookingId: b.bookingId })}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-xs font-black text-slate-700">Proof of delivery</a>
                    <button type="button" onClick={() => edit(b)} className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-xs font-black text-slate-700">Edit</button>
                    <button type="button" onClick={() => cancel(b)} className="rounded-lg border-2 border-red-200 px-3 py-1.5 text-xs font-black text-red-700">Cancel booking</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {data.bookings.some((b) => b.delivery.state === "cancelled") && (
        <label className="flex items-center gap-2 text-xs font-bold text-slate-600"><input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> Show cancelled bookings</label>
      )}
    </div>
  );
}
