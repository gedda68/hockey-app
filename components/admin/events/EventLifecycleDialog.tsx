"use client";
// Postpone (new date) or cancel (optional reason) an event from the admin events list.

import { useState } from "react";
import { toast } from "sonner";
import type { Event } from "@/types/event";

type Props = {
  mode: "postpone" | "cancel";
  event: Event;
  onClose: () => void;
  onDone: (patch: Partial<Event>) => void;
};

const FIELD = "mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800";

export default function EventLifecycleDialog({ mode, event, onClose, onDone }: Props) {
  const [date, setDate] = useState(String(event.startDate ?? "").slice(0, 10));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function apply() {
    if (mode === "postpone" && !date) { toast.error("Choose the new date."); return; }
    setBusy(true);
    try {
      const body = mode === "postpone"
        ? { status: "postponed", postponedTo: date, postponeReason: reason.trim() || undefined }
        : { status: "cancelled", cancelReason: reason.trim() || undefined };
      const res = await fetch(`/api/admin/events/${event.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        throw new Error(b?.error ?? `Request failed (${res.status})`);
      }
      toast.success(mode === "postpone" ? "Event postponed." : "Event cancelled.");
      onDone(mode === "postpone"
        ? ({ status: "postponed", startDate: date, endDate: date } as unknown as Partial<Event>)
        : ({ status: "cancelled" } as Partial<Event>));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update the event");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="text-lg font-black uppercase text-[var(--brand-ink,#06054e)]">{mode === "postpone" ? "Postpone" : "Cancel"} “{event.name}”</h2>
        {mode === "postpone" && (
          <label className="mt-4 block text-xs font-black uppercase tracking-wider text-slate-500">New date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} />
          </label>
        )}
        <label className="mt-4 block text-xs font-black uppercase tracking-wider text-slate-500">Reason (optional)
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={FIELD} />
        </label>
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-black uppercase text-slate-600">Back</button>
          <button type="button" onClick={apply} disabled={busy}
            className={`rounded-xl px-5 py-2 text-sm font-black uppercase text-white disabled:opacity-50 ${mode === "cancel" ? "bg-red-600" : "bg-amber-600"}`}>
            {busy ? "Saving…" : mode === "postpone" ? "Postpone" : "Cancel event"}
          </button>
        </div>
      </div>
    </div>
  );
}
