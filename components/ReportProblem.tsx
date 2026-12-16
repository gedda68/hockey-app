"use client";

// "Report a problem": a small link that opens a form. Sends the page path (never the query string) and what the person typed.
import { useState } from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { KIND_LABEL, KINDS } from "@/lib/support/problemReport";

export default function ReportProblem({ className, label = "Report a problem", signedIn = false, clubId, associationId }: { className?: string; label?: string; signedIn?: boolean; clubId?: string; associationId?: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("broken");
  const [message, setMessage] = useState("");
  const [contactOk, setContactOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    const r = await fetch("/api/public/problem-report", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, message, path, contactOk, clubId, associationId }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setBusy(false);
    if (r?.ok) { toast.success("Thanks, we have it"); setOpen(false); setMessage(""); } else toast.error(d?.error || "Couldn't send. Try again in a minute.");
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className ?? "text-xs font-bold underline"}>{label}</button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Report a problem" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
            <h2 className="text-lg font-black">Report a problem</h2>
            <label className="block text-xs font-bold text-slate-600">What kind of problem?
              <select value={kind} onChange={(e) => setKind(e.target.value as (typeof KINDS)[number])} className="mt-1 block w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm">
                {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">What happened?
              <textarea value={message} maxLength={2000} rows={5} onChange={(e) => setMessage(e.target.value)} placeholder="What were you trying to do, and what did you see instead?" className="mt-1 block w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm" />
            </label>
            <p className="text-xs text-slate-500">We note the page you are on ({path}). Please don&apos;t include passwords or medical details.</p>
            {signedIn && <label className="flex items-center gap-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={contactOk} onChange={(e) => setContactOk(e.target.checked)} /> You can contact me about this</label>}
            <div className="flex gap-2">
              <button type="button" disabled={busy || message.trim().length < 5} onClick={send} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black text-white disabled:opacity-50">Send</button>
              <button type="button" onClick={() => setOpen(false)} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
