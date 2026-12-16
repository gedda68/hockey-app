"use client";

// Problems people reported from the club's or association's pages: read them, mark them seen or resolved.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { KIND_LABEL, type ProblemStatus } from "@/lib/support/problemReport";

type Report = { reportId: string; kind: keyof typeof KIND_LABEL; message: string; path?: string; contact?: string | null; status: ProblemStatus; createdAt: string; note?: string };
const TONE: Record<ProblemStatus, string> = { new: "bg-red-100 text-red-700", seen: "bg-amber-100 text-amber-800", resolved: "bg-emerald-100 text-emerald-700" };
const WORD: Record<ProblemStatus, string> = { new: "New", seen: "Seen", resolved: "Resolved" };
const when = (s: string) => new Date(s).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function ProblemReportsClient({ scopeType, scopeId }: { scopeType?: "club" | "association"; scopeId?: string }) {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState<"open" | "all">("open");
  const qs = useCallback(() => { const q = new URLSearchParams(); if (scopeType) q.set("scopeType", scopeType); if (scopeId) q.set("scopeId", scopeId); return q.toString(); }, [scopeType, scopeId]);

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/problem-reports?${qs()}`, { credentials: "include", cache: "no-store" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) { setReports(d.reports ?? []); setError(""); } else setError(d?.error || "Couldn't load");
  }, [qs]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const mark = async (reportId: string, status: ProblemStatus) => {
    const r = await fetch(`/api/admin/problem-reports?${qs()}`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportId, status }) }).catch(() => null);
    if (r?.ok) { toast.success(WORD[status]); await load(); } else toast.error("Couldn't update");
  };

  if (error) return <p className="m-6 rounded-2xl bg-white p-6 text-center text-sm font-semibold text-slate-500">{error}</p>;
  if (!reports) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div>;
  const list = reports.filter((r) => show === "all" || r.status !== "resolved");

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Reported problems</h1>
          <p className="text-sm text-slate-600">What people told us went wrong, with the page they were on. Admins are also emailed when one comes in.</p>
        </div>
        <div className="flex gap-1">
          {(["open", "all"] as const).map((k) => <button key={k} type="button" onClick={() => setShow(k)} className={`rounded-lg px-3 py-1.5 text-xs font-black ${show === k ? "bg-[var(--brand-frame,#06054e)] text-white" : "border-2 border-slate-200 text-slate-700"}`}>{k === "open" ? "Open" : "All"}</button>)}
        </div>
      </div>
      {list.length === 0 ? <p className="rounded-2xl bg-white p-6 text-center text-sm font-semibold text-slate-500">Nothing to look at.</p> : (
        <ul className="space-y-3">
          {list.map((r) => (
            <li key={r.reportId} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-black text-slate-900">{KIND_LABEL[r.kind] ?? KIND_LABEL.other}</p>
                <span className={`rounded-full px-2.5 py-1 text-xs font-black ${TONE[r.status]}`}>{WORD[r.status]}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{r.message}</p>
              <p className="mt-1 text-xs text-slate-500">{when(r.createdAt)}{r.path ? ` · ${r.path}` : ""}{r.contact ? ` · ${r.contact}` : ""}</p>
              <div className="mt-2 flex gap-2">
                {r.status === "new" && <button type="button" onClick={() => mark(r.reportId, "seen")} className="rounded-lg border-2 border-slate-200 px-3 py-1 text-xs font-black text-slate-700">Mark seen</button>}
                {r.status !== "resolved" ? <button type="button" onClick={() => mark(r.reportId, "resolved")} className="rounded-lg bg-[var(--brand-frame,#06054e)] px-3 py-1 text-xs font-black text-white">Resolved</button> : <button type="button" onClick={() => mark(r.reportId, "new")} className="rounded-lg border-2 border-slate-200 px-3 py-1 text-xs font-black text-slate-700">Reopen</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
