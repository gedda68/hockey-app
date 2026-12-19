"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

interface Member { memberId: string; name: string; clubId: string; dateOfBirth: string; email: string; status: string; hasLogin: boolean }
interface Candidate { key: string; confidence: "high" | "medium" | "low"; reason: string; members: Member[] }
interface Merge { mergeId: string; survivorId: string; loserId: string; loserName: string; mergedAt: string; undoUntil: string; undone: boolean; canUndo: boolean }

const LABEL = { high: "Very likely the same person", medium: "Possibly the same person", low: "Check carefully (may be family)" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

export default function DuplicateMerge({ associationId }: { associationId: string }) {
  const base = `/api/admin/associations/${encodeURIComponent(associationId)}/duplicates`;
  const [data, setData] = useState<{ candidates: Candidate[]; merges: Merge[]; undoDays: number } | null>(null);
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");

  const load = useCallback(() => {
    fetch(base).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setData(d); }).catch(() => undefined);
  }, [base]);
  useEffect(load, [load]);

  async function merge(c: Candidate) {
    const survivorId = keep[c.key];
    if (!survivorId) return;
    const losers = c.members.filter((m) => m.memberId !== survivorId);
    if (!(await askConfirm(`Merge ${losers.map((l) => l.name).join(" and ")} into the record you chose to keep? You can undo this for ${data?.undoDays ?? 30} days.`))) return;
    setBusy(c.key);
    let failed = "";
    for (const l of losers) {
      const r = await fetch(`${base}/merge`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ survivorId, loserId: l.memberId }) }).catch(() => null);
      if (!r?.ok) { failed = ((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn’t merge"; break; }
    }
    setBusy("");
    if (failed) toast.error(failed); else toast.success("Merged");
    load();
  }

  async function undo(m: Merge) {
    setBusy(m.mergeId);
    const r = await fetch(`${base}/undo`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mergeId: m.mergeId }) }).catch(() => null);
    setBusy("");
    if (r?.ok) toast.success("Merge undone");
    else toast.error(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn’t undo");
    load();
  }

  if (!data) return <p className="text-sm font-semibold text-slate-500">Looking for duplicates…</p>;
  return (
    <div className="grid max-w-4xl gap-6">
      <p className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-4 text-sm font-semibold text-slate-700">
        Pick the record to keep. Everything the other record holds (registrations, history, roles, family links) moves onto it, and the other record is removed.
        Both records are kept for {data.undoDays} days so you can undo. If both have their own login, merge by hand so no account is lost.
      </p>
      {data.candidates.length === 0 && <p className="text-sm font-semibold text-slate-600">No likely duplicates found.</p>}
      {data.candidates.map((c) => (
        <section key={c.key} className="rounded-2xl border-2 border-slate-200 p-5">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">{LABEL[c.confidence]} · {c.reason}</p>
          <div className="mt-3 grid gap-2">
            {c.members.map((m) => (
              <label key={m.memberId} className={`flex cursor-pointer flex-wrap items-center gap-3 rounded-xl border-2 p-3 ${keep[c.key] === m.memberId ? "border-[var(--brand-ink,#06054e)] bg-slate-50" : "border-slate-200"}`}>
                <input type="radio" name={c.key} checked={keep[c.key] === m.memberId} onChange={() => setKeep({ ...keep, [c.key]: m.memberId })} className="h-5 w-5" />
                <span className="font-black text-[var(--brand-ink,#06054e)]">{m.name || m.memberId}</span>
                <span className="text-sm font-semibold text-slate-600">{m.memberId} · {m.clubId || "no club"} · born {m.dateOfBirth || "unknown"} · {m.status || "no status"}{m.email ? ` · ${m.email}` : ""}{m.hasLogin ? " · has a login" : ""}</span>
              </label>
            ))}
          </div>
          <button disabled={!keep[c.key] || busy === c.key} onClick={() => merge(c)} className="mt-4 rounded-xl bg-[var(--brand-ink,#06054e)] px-5 py-3 text-sm font-black uppercase text-white disabled:opacity-40">
            {busy === c.key ? "Merging…" : "Keep selected and merge the rest into it"}
          </button>
        </section>
      ))}
      {data.merges.length > 0 && (
        <section className="rounded-2xl border-2 border-slate-200 p-5">
          <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Recent merges</h2>
          <ul className="mt-3 grid gap-2">
            {data.merges.map((m) => (
              <li key={m.mergeId} className="flex flex-wrap items-center gap-3 text-sm font-semibold text-slate-700">
                <span>{m.loserName || m.loserId} ({m.loserId}) merged into {m.survivorId} on {day(m.mergedAt)}</span>
                {m.undone ? <span className="text-slate-500">Undone</span> : m.canUndo ? (
                  <button disabled={busy === m.mergeId} onClick={() => undo(m)} className="rounded-lg border-2 border-slate-300 px-3 py-1 font-black text-[var(--brand-ink,#06054e)]">Undo (until {day(m.undoUntil)})</button>
                ) : <span className="text-slate-500">Undo window ended</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
