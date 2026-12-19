"use client";

// Private view-only links to saved reports: make one with an expiry, copy or email it, switch it off.
import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { SHAREABLE } from "@/lib/insights/shareKinds";

interface Snap { snapshotId: string; kind: string; title: string; createdAt: string }
interface Share { shareId: string; title: string; createdAt: string; expiresAt: string; active: boolean; revokedAt?: string }

const day = (s: string) => new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function ReportShareLinks({ base, snaps }: { base: string; snaps: Snap[] }) {
  const options = snaps.filter((s) => SHAREABLE.includes(s.kind));
  const [shares, setShares] = useState<Share[]>([]);
  const [denied, setDenied] = useState(false);
  const [pick, setPick] = useState("");
  const [days, setDays] = useState(14);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ url: string; title: string; expiresAt: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`${base}/share`, { credentials: "include" });
    if (r.status === 403) { setDenied(true); return; }
    if (r.ok) setShares((await r.json()).shares);
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  async function make() {
    const id = pick || options[0]?.snapshotId;
    if (!id) return;
    setBusy(true);
    try {
      const r = await fetch(`${base}/share`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ snapshotId: id, days }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn't make the link");
      setFresh({ url: `${window.location.origin}/shared/${j.token}`, title: j.title, expiresAt: j.expiresAt });
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't make the link"); }
    finally { setBusy(false); }
  }
  async function revoke(id: string) {
    if (!(await askConfirm("Switch this link off? Anyone who has it will no longer be able to open the report."))) return;
    const r = await fetch(`${base}/share?shareId=${encodeURIComponent(id)}`, { method: "DELETE", credentials: "include" });
    if (r.ok) { toast.success("Link switched off"); if (fresh) setFresh(null); await load(); } else toast.error("Couldn't switch it off");
  }

  if (denied) return null;
  return (
    <section className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5">
      <div>
        <h3 className="font-black text-slate-800">Share a saved report</h3>
        <p className="text-sm text-slate-600">Make a private, view-only link that stops working on the date you choose. Anyone who has the link can read that one report, so send it only to the people who should see it. Reports that can list people can&apos;t be shared this way.</p>
      </div>
      {options.length === 0 ? <p className="text-sm text-slate-500">Save a report such as Member and player counts or the club league table, then share it here.</p> : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-black uppercase text-slate-500">Report
            <select className="ml-2 rounded-lg border-2 border-slate-200 px-2 py-1.5 text-sm font-semibold normal-case text-slate-800" value={pick || options[0].snapshotId} onChange={(e) => setPick(e.target.value)}>
              {options.map((s) => <option key={s.snapshotId} value={s.snapshotId}>{s.title} (saved {day(s.createdAt)})</option>)}
            </select>
          </label>
          <label className="text-xs font-black uppercase text-slate-500">Works for
            <select className="ml-2 rounded-lg border-2 border-slate-200 px-2 py-1.5 text-sm font-semibold normal-case text-slate-800" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}
            </select>
          </label>
          <button disabled={busy} onClick={() => void make()} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-black text-white disabled:opacity-50">Make link</button>
        </div>
      )}
      {fresh && (
        <div className="space-y-2 rounded-xl bg-teal-50 p-3 text-sm">
          <p className="font-bold text-teal-900">Link ready. It is shown once, so copy it now. It works until {day(fresh.expiresAt)}.</p>
          <input readOnly aria-label="Private link" value={fresh.url} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-lg border border-teal-200 bg-white px-2 py-1.5 font-mono text-xs" />
          <div className="flex gap-2">
            <button className="rounded-lg bg-teal-600 px-3 py-1 font-black text-white" onClick={() => { void navigator.clipboard.writeText(fresh.url).then(() => toast.success("Link copied")); }}>Copy</button>
            <a className="rounded-lg border border-teal-300 px-3 py-1 font-black text-teal-800" href={`mailto:?subject=${encodeURIComponent(fresh.title)}&body=${encodeURIComponent(`Here is the report (view only, works until ${day(fresh.expiresAt)}):\n${fresh.url}`)}`}>Email it</a>
          </div>
        </div>
      )}
      {shares.length > 0 && (
        <ul className="divide-y divide-slate-100 text-sm">
          {shares.map((s) => (
            <li key={s.shareId} className="flex flex-wrap items-center gap-3 py-2">
              <span className="flex-1 font-semibold text-slate-800">{s.title}</span>
              <span className="text-xs text-slate-500">made {day(s.createdAt)} · {s.revokedAt ? "switched off" : s.active ? `works until ${day(s.expiresAt)}` : "expired"}</span>
              {s.active && <button className="font-black text-red-700 underline" onClick={() => void revoke(s.shareId)}>Switch off</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
