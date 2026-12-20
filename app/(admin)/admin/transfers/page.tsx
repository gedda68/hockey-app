// app/(admin)/admin/transfers/page.tsx
// Club transfers. Players (or parents) ask to move; the new club accepts, the old club releases, and where the
// association requires it the association clears. Each side only sees the buttons for its own step.

"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { GROUND_LABEL, REFUSAL_GROUNDS, RELEASE_DAYS, type Transfer } from "@/lib/transfers/rules";

type Row = Transfer & { owingCents?: number; you: { requester: boolean; source: boolean; destination: boolean; association: boolean }; releaseDue: boolean };

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const alt = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-slate-100 text-slate-700";
const LABEL: Record<string, string> = { requested: "Waiting for the new club", awaiting_release: "Waiting for the old club to release", awaiting_clearance: "Waiting for the association to clear", awaiting_payment: "Waiting for the release fee to be paid", completed: "Complete", recalled: "Recalled by the player's own club", cancelled: "Cancelled (injury, illness or exceptional circumstances)", refused: "Refused", withdrawn: "Withdrawn" };

export default function TransfersPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [clubs, setClubs] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [f, setF] = useState<Record<string, string>>({});
  const [divisions, setDivisions] = useState<{ ageCategory: string; division: string; grade: string }[]>([]);
  useEffect(() => {
    if (f.kind !== "second_club" || !f.toClubId) return;
    let live = true;
    fetch(`/api/admin/transfers?view=divisions&clubId=${encodeURIComponent(f.toClubId)}`).then((r) => r.json()).then((d) => { if (live) setDivisions(d.divisions ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [f.kind, f.toClubId]);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/transfers");
    const d = await res.json().catch(() => ({}));
    if (res.ok) setRows(d.transfers ?? []);
    setLoaded(true);
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/transfers").then((r) => r.json()).then((d) => { if (live) { setRows(d.transfers ?? []); setLoaded(true); } }).catch(() => { if (live) setLoaded(true); });
    fetch("/api/admin/transfers?view=clubs").then((r) => r.json()).then((d) => { if (live) setClubs(d.clubs ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  async function send(url: string, method: string, body: unknown, done: string) {
    setError(""); setInfo("");
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Could not save"); return; }
    setInfo(done); load();
  }
  const act = (t: Row, action: string, extra: Record<string, unknown> = {}, done = "Saved.") => send(`/api/admin/transfers/${t.transferId}`, "PATCH", { action, note: f[t.transferId], ...extra }, done);

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader title="Transfers" subtitle="Move between clubs: the new club accepts, the old club releases, the association clears if required" />
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6">
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
        {info && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{info}</p>}

        <section className="space-y-2 rounded-2xl bg-white p-4 shadow">
          <h2 className="font-black text-slate-800">Ask for a transfer, or to play for a second club</h2>
          <select className={input} aria-label="What do you want to do" value={f.kind ?? "move"} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            <option value="move">Move to another club</option>
            <option value="second_club">Also play for another club this season (one age category)</option>
          </select>
          {f.kind === "second_club" && <>
            <select className={input} aria-label="Division and grade at the other club" value={f.divKey ?? ""} onChange={(e) => { const d = divisions[Number(e.target.value)]; setF({ ...f, divKey: e.target.value, ageCategory: d?.ageCategory ?? "", division: d?.division ?? "", grade: d?.grade ?? "" }); }}>
              <option value="">{f.toClubId ? "Division the player will play…" : "Choose the other club first"}</option>
              {divisions.map((d, i) => <option key={i} value={i}>{d.division}{d.grade ? ` (${d.grade})` : ""} · {d.ageCategory}</option>)}
            </select>
            <p className="text-xs font-semibold text-slate-600">Allowed only if the player&apos;s own club does not offer that division or grade. Their own club releases them and may charge a release fee, which the player pays before they can play.</p>
          </>}
          <input className={input} aria-label="Player's member ID (leave blank for yourself)" placeholder="Player's member ID (leave blank for yourself)" value={f.memberId ?? ""} onChange={(e) => setF({ ...f, memberId: e.target.value })} />
          <select className={input} aria-label="New club" value={f.toClubId ?? ""} onChange={(e) => setF({ ...f, toClubId: e.target.value })}>
            <option value="">New club…</option>
            {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input className={input} aria-label="Reason" placeholder="Reason (optional)" value={f.reason ?? ""} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          {f.kind === "second_club" && <input className={input} aria-label="Association exception reason" placeholder="Association only: reason to allow it when the player already has a team in that category (30+ characters)" value={f.overrideReason ?? ""} onChange={(e) => setF({ ...f, overrideReason: e.target.value })} />}
          <button className={btn} onClick={() => send("/api/admin/transfers", "POST", { memberId: f.memberId || undefined, toClubId: f.toClubId, reason: f.reason, ...(f.kind === "second_club" ? { kind: "second_club", ageCategory: f.ageCategory, division: f.division, grade: f.grade, overrideReason: f.overrideReason } : {}) }, f.kind === "second_club" ? "Request made." : "Transfer requested.")}>{f.kind === "second_club" ? "Ask to play for this club" : "Request transfer"}</button>
        </section>

        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : rows.length === 0 && <p className="text-sm font-semibold text-slate-500">No transfers to show.</p>}
        {rows.map((t) => (
          <div key={t.transferId} className="rounded-2xl bg-white p-4 shadow">
            <p className="font-black text-slate-900">{t.memberName} <span className="font-semibold text-slate-500">{t.fromClubName} → {t.toClubName}</span>{t.kind === "second_club" && <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-black uppercase text-indigo-700">Also plays {t.division ?? t.ageCategory}{t.grade ? ` (${t.grade})` : ""}</span>}</p>
            <p className="text-xs font-bold uppercase text-slate-500">{LABEL[t.status]}{t.requiresClearance ? " · association clearance required" : ""}</p>
            {t.kind === "second_club" && !!t.releaseFeeCents && <p className="mt-1 text-xs font-bold text-slate-700">Release fee: ${(t.releaseFeeCents / 100).toFixed(2)}{t.status === "awaiting_payment" ? ". The player pays it in My fees, then can play for both clubs." : ""}</p>}
            {!!t.owingCents && <p className="mt-1 text-xs font-bold text-red-700">Fees owing: ${(t.owingCents / 100).toFixed(2)}. They must be paid or waived before this transfer can be approved.</p>}
            {t.removedFromTeams?.length ? <p className="mt-1 text-xs font-bold text-slate-600">Removed from {t.removedFromTeams.length} team(s) at the old club. The new club&apos;s registrar places them in a team.</p> : null}
            {t.refusal && <p className="mt-1 text-xs font-bold text-amber-700">Release refused: {GROUND_LABEL[t.refusal.ground]}. {t.refusal.detail}</p>}
            {t.kind === "second_club" && ["completed", "awaiting_payment"].includes(t.status) && (t.you.source || t.you.destination || t.you.association || t.you.requester) && (
              <div className="mt-2 space-y-2">
                <input className={input} aria-label="Reason" placeholder="Reason (needed to cancel for injury, illness or exceptional circumstances)" value={f[t.transferId] ?? ""} onChange={(e) => setF({ ...f, [t.transferId]: e.target.value })} />
                <div className="flex flex-wrap gap-2">
                  {t.you.source && <button className={alt} onClick={() => act(t, "recall", {}, "Recalled. The release fee goes back to the player.")}>Recall player (7+ days before their next match)</button>}
                  <button className="text-xs font-black uppercase text-red-700" onClick={() => act(t, "cancel_exceptional", {}, "Cancelled. Any release fee is refunded.")}>Cancel: injury, illness or exceptional circumstances</button>
                </div>
              </div>
            )}
            {["requested", "awaiting_release", "awaiting_clearance", "awaiting_payment"].includes(t.status) && (
              <div className="mt-2 space-y-2">
                <input className={input} aria-label="Note" placeholder="Note or reason (needed to decline, refuse or overrule)" value={f[t.transferId] ?? ""} onChange={(e) => setF({ ...f, [t.transferId]: e.target.value })} />
                <div className="flex flex-wrap gap-2">
                  {t.status === "requested" && t.you.destination && <><button className={btn} onClick={() => act(t, "accept", {}, "Accepted.")}>Accept player</button><button className={alt} onClick={() => act(t, "decline")}>Decline</button></>}
                  {t.status === "awaiting_release" && t.you.source && !t.refusal && <>
                    {t.kind === "second_club" && <input type="number" min="0" step="0.01" className={alt} aria-label="Release fee in dollars (0 for none)" placeholder="Release fee $ (0 for none)" value={f[`fee${t.transferId}`] ?? ""} onChange={(e) => setF({ ...f, [`fee${t.transferId}`]: e.target.value })} />}
                    <button className={btn} onClick={() => act(t, "release", { feeCents: Math.round(Number(f[`fee${t.transferId}`] || 0) * 100) }, "Released.")}>Release player</button>
                    <select className={alt} aria-label="Ground for refusing" value={f[`g${t.transferId}`] ?? ""} onChange={(e) => setF({ ...f, [`g${t.transferId}`]: e.target.value })}><option value="">Refuse because…</option>{REFUSAL_GROUNDS.map((g) => <option key={g} value={g}>{GROUND_LABEL[g]}</option>)}</select>
                    <button className={alt} onClick={() => act(t, "refuse_release", { ground: f[`g${t.transferId}`] })}>Refuse release</button></>}
                  {t.status === "awaiting_release" && t.you.association && t.refusal && <button className={btn} onClick={() => act(t, "override_release", {}, "Refusal overruled.")}>Overrule refusal</button>}
                  {t.status === "awaiting_release" && t.releaseDue && !t.refusal && (t.you.association || t.you.destination) && <button className={btn} onClick={() => act(t, "deem_release", {}, "Release given.")}>No reply in {RELEASE_DAYS} days: release</button>}
                  {t.status === "awaiting_clearance" && t.you.association && <><button className={btn} onClick={() => act(t, "clear", {}, "Cleared. The player has moved.")}>Clear transfer</button><button className={alt} onClick={() => act(t, "refuse_clearance")}>Refuse clearance</button></>}
                  {t.you.requester && <button className="text-xs font-black uppercase text-red-700" onClick={() => act(t, "withdraw", {}, "Withdrawn.")}>Withdraw</button>}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
