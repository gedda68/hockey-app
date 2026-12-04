"use client";

// My meetings: the AGMs and special meetings called for my club. Reply, add to a calendar, nominate someone,
// and answer nominations made of me (consent) or that name me as seconder.

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import PageHeader from "@/components/admin/PageHeader";
import PersonPicker, { type Person } from "@/components/meetings/PersonPicker";

interface Position { positionId: string; title: string; seats: number; termYears: number; remainderEnds?: string }
interface Meeting {
  meetingId: string; kind: string; title: string; meetingAt: string; location?: string; onlineLink?: string; description?: string;
  nominationsOpen: boolean; nominationsCloseAt?: string; phase: string; myRsvp: string | null; positions: Position[];
  candidates: { positionId: string; title: string; names: string[] }[] | null;
  links: { google: string; ics: string };
}
interface MyNom {
  nominationId: string; position: string; nomineeName: string; nominatorName: string; seconderName: string;
  consent: string; seconded: boolean; iAm: { nominee: boolean; nominator: boolean; seconder: boolean }; notice: string | null; valid: boolean;
}

const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const post = (url: string, method: string, body: unknown) => fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function MeetingCard({ m, openNominate, reload }: { m: Meeting; openNominate: boolean; reload: () => void }) {
  const [noms, setNoms] = useState<MyNom[]>([]);
  const [showForm, setShowForm] = useState(openNominate);
  const [positionId, setPositionId] = useState(m.positions[0]?.positionId ?? "");
  const [nominee, setNominee] = useState<Person | null>(null);
  const [seconder, setSeconder] = useState<Person | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/member/meetings/${encodeURIComponent(m.meetingId)}`;

  const [tick, setTick] = useState(0);
  const loadNoms = () => setTick((t) => t + 1);
  useEffect(() => {
    let live = true;
    fetch(`${base}/nominations`, { credentials: "include" }).then((r) => (r.ok ? r.json() : { nominations: [] })).then((d) => { if (live) setNoms(d.nominations ?? []); });
    return () => { live = false; };
  }, [base, tick]);

  async function rsvp(response: string) {
    const r = await post(`${base}/rsvp`, "POST", { response });
    if (r.ok) { toast.success(response === "attending" ? "You're down to attend" : "Apologies recorded"); reload(); } else toast.error((await r.json()).error ?? "Failed");
  }
  async function nominate() {
    if (!nominee || !seconder || !positionId) { toast.error("Choose a position, a nominee and a seconder"); return; }
    setBusy(true);
    const r = await post(`${base}/nominations`, "POST", { positionId, nomineeId: nominee.memberId, seconderId: seconder.memberId });
    setBusy(false);
    if (r.ok) { toast.success("Nomination sent. The nominee and seconder have to confirm it."); setNominee(null); setSeconder(null); setShowForm(false); loadNoms(); }
    else toast.error((await r.json()).error ?? "Failed");
  }
  async function act(nominationId: string, action: string) {
    const r = await post(`${base}/nominations`, "PATCH", { nominationId, action });
    if (r.ok) loadNoms(); else toast.error((await r.json()).error ?? "Failed");
  }

  return (
    <section className="rounded-2xl border bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{m.title}</h2>
          <p className="mt-1 text-sm text-slate-600">{fmt(m.meetingAt)}{m.location ? ` · ${m.location}` : ""}{m.onlineLink ? <> · <a className="underline" href={m.onlineLink} target="_blank" rel="noreferrer">Join online</a></> : null}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button onClick={() => rsvp("attending")} className={`rounded-lg px-3 py-1.5 font-medium ${m.myRsvp === "attending" ? "bg-emerald-600 text-white" : "border"}`}>I&apos;ll attend</button>
          <button onClick={() => rsvp("apologies")} className={`rounded-lg px-3 py-1.5 font-medium ${m.myRsvp === "apologies" ? "bg-slate-700 text-white" : "border"}`}>Apologies</button>
          <a href={m.links.google} target="_blank" rel="noreferrer" className="rounded-lg border px-3 py-1.5">Google Calendar</a>
          <a href={m.links.ics} className="rounded-lg border px-3 py-1.5">.ics</a>
        </div>
      </div>
      {m.description && <p className="mt-3 whitespace-pre-line text-sm text-slate-700">{m.description}</p>}

      <h3 className="mt-5 text-sm font-semibold uppercase tracking-wide text-slate-500">Positions up for election</h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {m.positions.map((p) => (
          <li key={p.positionId} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span className="font-medium">{p.title}</span> <span className="text-slate-500">· {p.seats} seat{p.seats > 1 ? "s" : ""} · {p.remainderEnds ? `rest of term to ${p.remainderEnds}` : p.termYears > 1 ? `${p.termYears} year term` : "1 year"}</span>
            {m.candidates && <div className="mt-1 text-xs text-slate-600">Candidates: {m.candidates.find((c) => c.positionId === p.positionId)?.names.join(", ") || "none yet"}</div>}
          </li>
        ))}
      </ul>

      {noms.length > 0 && (
        <div className="mt-5 space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Nominations involving you</h3>
          {noms.map((n) => (
            <div key={n.nominationId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
              <span><b>{n.nomineeName}</b> for {n.position}<span className="text-slate-500"> · nominated by {n.nominatorName}, seconded by {n.seconderName}</span>
                {n.notice && <span className="ml-2 rounded bg-red-50 px-2 py-0.5 text-red-700">{n.notice}</span>}</span>
              <span className="flex gap-2">
                {n.iAm.nominee && n.consent === "pending" && <><button className="rounded bg-emerald-600 px-3 py-1 text-white" onClick={() => act(n.nominationId, "consent")}>I consent</button><button className="rounded border px-3 py-1" onClick={() => act(n.nominationId, "decline")}>Decline</button></>}
                {n.iAm.seconder && !n.seconded && <button className="rounded bg-emerald-600 px-3 py-1 text-white" onClick={() => act(n.nominationId, "second")}>I second this</button>}
                {(n.iAm.nominator || n.iAm.nominee) && <button className="rounded border px-3 py-1" onClick={() => act(n.nominationId, "withdraw")}>Withdraw</button>}
                {n.consent === "given" && n.seconded && !n.notice && <span className="text-emerald-700">Complete</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      {m.nominationsOpen && (
        <div className="mt-5">
          {!showForm ? <button className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: "var(--brand-primary, #06054e)" }} onClick={() => setShowForm(true)}>Nominate someone</button> : (
            <div className="space-y-3 rounded-xl border bg-slate-50 p-4">
              <p className="text-sm text-slate-600">Closes {fmt(m.nominationsCloseAt)}. You are the nominator; the nominee gives consent and the seconder confirms, both from their own My meetings page. The nominee, nominator and seconder must be current members. To nominate someone who isn&apos;t a member yet, give the Secretary a signed nomination form.</p>
              <label className="block text-sm font-medium">Position
                <select className="mt-1 w-full rounded-lg border px-3 py-2" value={positionId} onChange={(e) => setPositionId(e.target.value)}>
                  {m.positions.map((p) => <option key={p.positionId} value={p.positionId}>{p.title}</option>)}
                </select></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><p className="mb-1 text-sm font-medium">Nominee</p><PersonPicker meetingId={m.meetingId} value={nominee} onChange={setNominee} /></div>
                <div><p className="mb-1 text-sm font-medium">Seconder</p><PersonPicker meetingId={m.meetingId} value={seconder} onChange={setSeconder} /></div>
              </div>
              <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={nominate}>Send nomination</button><button className="rounded-lg border px-4 py-2 text-sm" onClick={() => setShowForm(false)}>Cancel</button></div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Inner() {
  const sp = useSearchParams();
  const focus = sp.get("meetingId");
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [tick, setTick] = useState(0);
  const load = () => setTick((t) => t + 1);
  useEffect(() => {
    let live = true;
    fetch("/api/member/meetings", { credentials: "include" }).then((r) => (r.ok ? r.json() : { meetings: [] })).then((d) => { if (live) setMeetings(d.meetings ?? []); });
    return () => { live = false; };
  }, [tick]);
  const list = (meetings ?? []).slice().sort((a, b) => (a.meetingId === focus ? -1 : b.meetingId === focus ? 1 : 0));
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 pb-12 pt-4 md:px-6">
      <PageHeader eyebrow="Governance" title="My meetings" subtitle="AGMs and special meetings for your club: reply, add them to your calendar and nominate" />
      {meetings === null ? <p className="text-sm text-slate-500">Loading…</p>
        : list.length === 0 ? <p className="rounded-2xl border bg-white p-8 text-center text-sm text-slate-500">No meetings have been called.</p>
        : list.map((m) => <MeetingCard key={m.meetingId} m={m} openNominate={sp.get("nominate") === "1" && m.meetingId === focus} reload={load} />)}
    </div>
  );
}

export default function MyMeetingsPage() {
  return <Suspense fallback={null}><Inner /></Suspense>;
}
