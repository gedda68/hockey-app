// app/(admin)/admin/audit/page.tsx
// Change history: who changed what, when. Scope is enforced by the API: platform administrators see
// everything, association administrators their association and clubs, club administrators their club.

"use client";

import { useCallback, useEffect, useState } from "react";
import { History, RefreshCw } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";

interface Entry {
  auditId: string;
  timestamp: string;
  userId: string;
  userEmail?: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  category: string;
  metadata?: { fields?: string[]; status?: number };
  scope?: { associationId?: string; clubId?: string };
  actorScope?: { role?: string; associationId?: string; clubId?: string };
}

const inputCls = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";

function when(iso: string) {
  return new Date(iso).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function AuditHistoryPage() {
  const { user } = useAuth();
  const isSuper = user?.role === "super-admin";
  const [entityType, setEntityType] = useState("");
  const [actor, setActor] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [orgId, setOrgId] = useState("");
  const [orgKind, setOrgKind] = useState<"clubId" | "associationId">("clubId");
  const [rows, setRows] = useState<Entry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (before?: string) => {
    setLoading(true);
    setError("");
    const q = new URLSearchParams();
    if (entityType) q.set("entityType", entityType);
    if (actor) q.set("actor", actor);
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (isSuper && orgId) q.set(orgKind, orgId);
    if (before) q.set("before", before);
    try {
      const res = await fetch(`/api/admin/audit?${q}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to load");
      setRows((prev) => (before ? [...prev, ...data.entries] : data.entries));
      setNext(data.next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [entityType, actor, from, to, orgId, orgKind, isSuper]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        eyebrow="Governance"
        title="Change history"
        subtitle={isSuper ? "Every change across the platform" : "Every change made in your organisation: who, what and when"}
        aside={<button onClick={() => load()} className="inline-flex items-center gap-2 rounded-xl bg-white/20 px-4 py-2 text-sm font-bold"><RefreshCw size={16} /> Refresh</button>}
      />

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        {isSuper && (
          <>
            <select className={inputCls} value={orgKind} onChange={(e) => setOrgKind(e.target.value as "clubId" | "associationId")} aria-label="Organisation type">
              <option value="clubId">Club id</option>
              <option value="associationId">Association id</option>
            </select>
            <input className={inputCls} placeholder="Organisation id (blank = all)" value={orgId} onChange={(e) => setOrgId(e.target.value)} />
          </>
        )}
        <input className={inputCls} placeholder="Type of record (e.g. nominations)" value={entityType} onChange={(e) => setEntityType(e.target.value)} />
        <input className={inputCls} placeholder="Who (email)" value={actor} onChange={(e) => setActor(e.target.value)} />
        <label className="text-xs font-bold text-slate-500">From <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs font-bold text-slate-500">To <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-black uppercase tracking-wide text-slate-500">
            <tr><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">What</th><th className="p-3">Record</th><th className="p-3">Fields sent</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.auditId} className="border-t border-slate-100 align-top">
                <td className="whitespace-nowrap p-3 text-slate-600">{when(r.timestamp)}</td>
                <td className="p-3"><div className="font-bold text-slate-800">{r.userEmail ?? r.userId}</div>{r.actorScope?.role && <div className="text-xs text-slate-500">{r.actorScope.role}</div>}</td>
                <td className="p-3 font-semibold text-slate-800">{r.action}</td>
                <td className="p-3 text-slate-600"><div>{r.resourceType}</div>{r.resourceId && <div className="text-xs text-slate-400">{r.resourceId}</div>}</td>
                <td className="p-3 text-xs text-slate-500">{r.metadata?.fields?.join(", ") || ""}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={5} className="p-8 text-center text-slate-500"><History className="mx-auto mb-2" size={28} />No changes recorded for these filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {loading && <p className="text-center text-sm font-bold text-slate-500">Loading…</p>}
      {next && !loading && (
        <div className="text-center"><button onClick={() => load(next)} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2 text-sm font-bold text-white">Load older changes</button></div>
      )}
    </div>
  );
}
