"use client";

// Year-end lock: entirely optional. Choose, season by season, what to close and when, or close it by hand. Reopen with a reason.
import { askConfirm, askText } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { AREAS, AREA_LABELS, type LockArea, type SeasonLock } from "@/lib/season/lock";

type Row = { season: string; lock: SeasonLock | null; status: "open" | "scheduled" | "closed" };
type Data = { org: { name: string; type: string; id: string }; today: string; seasons: Row[] };

const TONE = { open: "bg-slate-100 text-slate-700", scheduled: "bg-amber-100 text-amber-800", closed: "bg-red-100 text-red-700" };
const WORD = { open: "Open", scheduled: "Closes on a set date", closed: "Closed" };
const day = (s: string) => new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function SeasonLocksClient({ scopeType, scopeId }: { scopeType?: "club" | "association"; scopeId?: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ season: string; areas: LockArea[]; closeOn: string; note: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const qs = useCallback(() => { const q = new URLSearchParams(); if (scopeType) q.set("scopeType", scopeType); if (scopeId) q.set("scopeId", scopeId); return q.toString(); }, [scopeType, scopeId]);
  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/season-locks?${qs()}`, { credentials: "include", cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) { setData(d); setError(""); } else setError(d?.error || "Couldn't load");
  }, [qs]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const send = async (method: "PUT" | "POST", body: unknown, ok: string) => {
    setBusy(true);
    const r = await fetch(`/api/admin/season-locks?${qs()}`, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setBusy(false);
    if (r?.ok) { toast.success(ok); setEdit(null); await load(); } else toast.error(d?.error || "Couldn't save");
  };

  const lockNow = async (r: Row) => { if ((await askConfirm(`Close ${r.season} now? ${(r.lock?.areas ?? [...AREAS]).map((a) => AREA_LABELS[a].toLowerCase()).join(", ")} for ${r.season} can't be changed until it is reopened.`))) void send("POST", { season: r.season, action: "lock" }, "Closed"); };
  const reopen = async (r: Row) => { const reason = (await askText(`Why are you reopening ${r.season}? (kept in the history)`)); if (reason !== null) void send("POST", { season: r.season, action: "reopen", reason }, "Reopened"); };

  if (error) return <p className="m-6 rounded-2xl bg-white p-6 text-center text-sm font-semibold text-slate-500">{error}</p>;
  if (!data) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div>;
  const input = "mt-1 block w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm";

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Year-end lock</h1>
        <p className="text-sm text-slate-600">{data.org.name}. Optional: nothing is closed unless you set it up. For each season you can choose what to close (registrations, results, fee changes), set the date it closes on, or close it by hand. A closed season refuses changes until it is reopened, and every lock and reopen is kept in the history.</p>
        <p className="mt-1 text-xs text-slate-500">Covers: saving league results, online registrations, and per-person fee changes. Other screens, imports and the live scorer are not blocked yet.</p>
      </div>

      <ul className="space-y-3">
        {data.seasons.map((r) => (
          <li key={r.season} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-lg font-black text-slate-900">Season {r.season}</p>
                <p className="text-xs text-slate-600">
                  {r.lock?.areas?.length ? `Closes: ${r.lock.areas.map((a) => AREA_LABELS[a].toLowerCase()).join(", ")}` : "Nothing set up"}
                  {r.lock?.closeOn && r.status !== "closed" ? ` · on ${day(r.lock.closeOn)}` : ""}
                  {r.lock?.lockedAt && r.status === "closed" ? ` · closed ${day(r.lock.lockedAt)}` : ""}
                </p>
                {r.lock?.note ? <p className="text-xs text-slate-600">{r.lock.note}</p> : null}
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-black ${TONE[r.status]}`}>{WORD[r.status]}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {r.status === "closed" ? (
                <button type="button" disabled={busy} onClick={() => reopen(r)} className="rounded-lg border-2 border-red-200 px-3 py-1.5 text-xs font-black text-red-700">Reopen</button>
              ) : (
                <>
                  <button type="button" onClick={() => setEdit({ season: r.season, areas: r.lock?.areas?.length ? r.lock.areas : [...AREAS], closeOn: r.lock?.closeOn ?? "", note: r.lock?.note ?? "" })} className="rounded-lg border-2 border-slate-200 px-3 py-1.5 text-xs font-black text-slate-700">{r.lock ? "Change" : "Set up"}</button>
                  {r.lock && <button type="button" disabled={busy} onClick={() => lockNow(r)} className="rounded-lg bg-[var(--brand-frame,#06054e)] px-3 py-1.5 text-xs font-black text-white">Close now</button>}
                </>
              )}
            </div>
            {r.lock?.history?.length ? (
              <details className="mt-3 text-xs text-slate-600">
                <summary className="cursor-pointer font-bold">History</summary>
                <ul className="mt-1 space-y-0.5">{[...r.lock.history].reverse().slice(0, 20).map((h, i) => <li key={i}>{day(h.at)} · {h.by} · {h.action === "reopen" ? "reopened" : h.action === "lock" ? "closed" : "changed"}{h.reason ? `: ${h.reason}` : ""}</li>)}</ul>
              </details>
            ) : null}
          </li>
        ))}
      </ul>

      {edit && (
        <div className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          <h2 className="text-lg font-black text-slate-900">Season {edit.season}</h2>
          <fieldset>
            <legend className="text-xs font-bold text-slate-600">What to close</legend>
            <div className="mt-1 flex flex-wrap gap-4">
              {AREAS.map((a) => (
                <label key={a} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <input type="checkbox" checked={edit.areas.includes(a)} onChange={(e) => setEdit((x) => x && { ...x, areas: e.target.checked ? [...x.areas, a] : x.areas.filter((y) => y !== a) })} /> {AREA_LABELS[a]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-xs font-bold text-slate-600">Close automatically on (optional, leave empty to close by hand or never)
            <input type="date" value={edit.closeOn} onChange={(e) => setEdit((x) => x && { ...x, closeOn: e.target.value })} className={input} />
          </label>
          <label className="block text-xs font-bold text-slate-600">Note (optional)
            <input value={edit.note} maxLength={300} onChange={(e) => setEdit((x) => x && { ...x, note: e.target.value })} className={input} />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={busy || !edit.areas.length} onClick={() => send("PUT", { season: edit.season, areas: edit.areas, closeOn: edit.closeOn || null, note: edit.note }, "Saved")} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black text-white disabled:opacity-50">Save</button>
            <button type="button" onClick={() => setEdit(null)} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
