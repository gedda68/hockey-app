"use client";

// Meetings: call an AGM or special meeting, send the notice, take nominations, run the eligibility check,
// publish candidates and declare results. Positions elected become role invitations with a term end.

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import PageHeader from "@/components/admin/PageHeader";
import PersonPicker, { type Person } from "@/components/meetings/PersonPicker";

interface Role { roleKey: string; title: string; executive: boolean; category: string }
interface Purpose { label: string; noticeDays: number; calledBy: string; elects: boolean }
interface Position { positionId: string; roleKey: string; title: string; seats: number; termYears: number; executive: boolean; remainderEnds?: string }
interface Meeting {
  meetingId: string; kind: string; purpose: string; title: string; meetingAt: string; location?: string; onlineLink?: string; description?: string; quorum?: number;
  status: string; nominationsCloseAt?: string; positions: Position[]; eligibilityCheckedAt?: string; candidatesPublishedAt?: string; resultsDeclaredAt?: string;
  results?: { positionId: string; title: string; method: string; elected: { memberId: string; name?: string; status: string; error?: string }[] }[];
  minutesUrl?: string;
}
interface Nom { nominationId: string; positionId: string; nomineeId: string; nomineeName: string; nominatorName: string; seconderName: string; route: string; consent: string; seconded: boolean; status: string; valid: boolean; eligible: boolean | null; reason: string | null }
interface Due { roleKey: string; title: string; executive: boolean; holders: { name: string; expiresAt: string | null }[]; vacant: boolean; due: boolean }

const REASON: Record<string, string> = { NOT_FINANCIAL: "not a financial member", UNDER_AGE: "under 18", ONE_EXECUTIVE: "already holds an executive role" };
const STATUS: Record<string, string> = { draft: "Draft", noticed: "Notice sent", held: "Held", cancelled: "Cancelled" };
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const send = (url: string, method: string, body: unknown) => fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const card = "rounded-2xl border bg-white p-6 shadow-sm";
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

function NewMeeting({ roles, purposes, onDone }: { roles: Role[]; purposes: Record<string, Purpose>; onDone: () => void }) {
  const [purpose, setPurpose] = useState("agm");
  const [title, setTitle] = useState("");
  const [meetingAt, setMeetingAt] = useState("");
  const [location, setLocation] = useState("");
  const [onlineLink, setOnlineLink] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<Record<string, { on: boolean; termYears: number; seats: number; remainderEnds: string }>>({});
  const [due, setDue] = useState<Due[]>([]);
  const [busy, setBusy] = useState(false);
  const p = purposes[purpose];

  useEffect(() => {
    if (!meetingAt || purpose !== "agm") return;
    fetch(`/api/admin/meetings/positions-due?meetingAt=${encodeURIComponent(new Date(meetingAt).toISOString())}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { positions: [] })).then((d) => {
        setDue(d.positions ?? []);
        setPicked((cur) => { const next = { ...cur }; for (const x of d.positions ?? []) if (x.due && !next[x.roleKey]) next[x.roleKey] = { on: true, termYears: 1, seats: 1, remainderEnds: "" }; return next; });
      });
  }, [meetingAt, purpose]);

  const dueBy = useMemo(() => new Map(due.map((d) => [d.roleKey, d])), [due]);
  const set = (k: string, patch: Partial<{ on: boolean; termYears: number; seats: number; remainderEnds: string }>) =>
    setPicked((c) => ({ ...c, [k]: { ...(c[k] ?? { on: false, termYears: 1, seats: 1, remainderEnds: "" }), ...patch } }));

  async function create() {
    const positions = Object.entries(picked).filter(([, v]) => v.on).map(([roleKey, v]) => ({ roleKey, termYears: v.termYears, seats: v.seats, ...(v.remainderEnds ? { remainderEnds: v.remainderEnds } : {}) }));
    setBusy(true);
    const r = await send("/api/admin/meetings", "POST", { purpose, title, meetingAt: meetingAt ? new Date(meetingAt).toISOString() : "", location, onlineLink, description, positions });
    setBusy(false);
    if (r.ok) { toast.success("Meeting created. Send the notice when you're ready."); onDone(); } else toast.error((await r.json()).error ?? "Failed");
  }

  return (
    <div className={card + " space-y-4"}>
      <h2 className="text-lg font-bold">Call a meeting</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">What is it for
          <select className={input + " mt-1"} value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            {Object.entries(purposes).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">Called by {p?.calledBy}. {p?.noticeDays} days&apos; notice.</span></label>
        <label className="text-sm font-medium">Title<input className={input + " mt-1"} placeholder="Leave blank for the default" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="text-sm font-medium">Date and time<input type="datetime-local" className={input + " mt-1"} value={meetingAt} onChange={(e) => setMeetingAt(e.target.value)} /></label>
        <label className="text-sm font-medium">Place<input className={input + " mt-1"} value={location} onChange={(e) => setLocation(e.target.value)} /></label>
        <label className="text-sm font-medium">Online link (optional)<input className={input + " mt-1"} value={onlineLink} onChange={(e) => setOnlineLink(e.target.value)} /></label>
      </div>
      <label className="block text-sm font-medium">Business of the meeting (members see this in the notice)
        <textarea className={input + " mt-1"} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>

      {p?.elects && (
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Positions to elect</h3>
          <p className="mb-2 text-xs text-slate-500">{purpose === "agm" ? "Positions due are ticked for you: every annual position, plus any whose holder's term ends by this AGM, and anything vacant. A casual fill serves only the rest of the vacated term." : "Choose the vacant position and the date the vacated term ends."}</p>
          <div className="divide-y rounded-lg border">
            {roles.map((r) => {
              const v = picked[r.roleKey]; const d = dueBy.get(r.roleKey);
              return (
                <div key={r.roleKey} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <label className="flex min-w-48 flex-1 items-center gap-2"><input type="checkbox" checked={!!v?.on} onChange={(e) => set(r.roleKey, { on: e.target.checked })} />
                    <span className="font-medium">{r.title}</span>{r.executive && <span className="rounded bg-slate-100 px-1.5 text-xs">executive</span>}</label>
                  <span className="text-xs text-slate-500">{d ? (d.vacant ? "Vacant" : `Held by ${d.holders.map((h) => h.name).join(", ")}${d.due ? " · term ends by this meeting" : ""}`) : ""}</span>
                  {v?.on && <>
                    <label className="text-xs">Term (years)<input type="number" min={1} max={5} className="ml-1 w-14 rounded border px-1" value={v.termYears} onChange={(e) => set(r.roleKey, { termYears: Number(e.target.value) })} /></label>
                    <label className="text-xs">Seats<input type="number" min={1} max={12} className="ml-1 w-14 rounded border px-1" value={v.seats} onChange={(e) => set(r.roleKey, { seats: Number(e.target.value) })} /></label>
                    {purpose !== "agm" && <label className="text-xs">Term ends<input type="date" className="ml-1 rounded border px-1" value={v.remainderEnds} onChange={(e) => set(r.roleKey, { remainderEnds: e.target.value })} /></label>}
                  </>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <button disabled={busy} onClick={create} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">Create meeting</button>
    </div>
  );
}

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const [m, setM] = useState<Meeting | null>(null);
  const [noms, setNoms] = useState<Nom[]>([]);
  const [rsvps, setRsvps] = useState<Record<string, number>>({});
  const [form, setForm] = useState<{ positionId: string; nominee: Person | null; nominator: Person | null; seconder: Person | null; route: string; signed: boolean }>({ positionId: "", nominee: null, nominator: null, seconder: null, route: "notified", signed: true });
  const [picks, setPicks] = useState<Record<string, string[]>>({});
  const base = `/api/admin/meetings/${encodeURIComponent(id)}`;

  const [tick, setTick] = useState(0);
  const load = () => setTick((t) => t + 1);
  useEffect(() => {
    let live = true;
    fetch(base, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!live || !d) return;
      setM(d.meeting); setNoms(d.nominations ?? []); setRsvps(d.rsvps ?? {});
      setForm((f) => ({ ...f, positionId: f.positionId || d.meeting.positions[0]?.positionId || "" }));
    });
    return () => { live = false; };
  }, [base, tick]);

  async function act(action: string, extra: Record<string, unknown> = {}, ok?: string) {
    const r = await send(base, "PATCH", { action, ...extra });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { toast.success(ok ?? "Done"); if (action === "run-check") toast.message(`${d.checked} checked, ${d.ineligible} not eligible`); load(); } else toast.error(d.error ?? "Failed");
  }
  async function addNomination() {
    const { nominee, nominator, seconder } = form;
    if (!nominee || !nominator || !seconder) { toast.error("Choose the nominee, nominator and seconder"); return; }
    const r = await send(`${base}/nominations`, "POST", { positionId: form.positionId, nomineeId: nominee.memberId, nominatorId: nominator.memberId, seconderId: seconder.memberId, route: form.route, signedForm: form.signed });
    const d = await r.json();
    if (!r.ok) { toast.error(d.error ?? "Failed"); return; }
    if (d.nomination.eligible === false) toast.error(`Not eligible${d.nomination.reason ? `: ${REASON[d.nomination.reason] ?? d.nomination.reason}` : ""}. Rule them out without stating a reason publicly.`);
    else toast.success("Nomination recorded");
    setForm((f) => ({ ...f, nominee: null, nominator: null, seconder: null })); load();
  }
  async function declare() {
    if (!m) return;
    const results = m.positions.map((p) => {
      const ids = picks[p.positionId] ?? [];
      const valid = noms.filter((n) => n.positionId === p.positionId && n.valid);
      return { positionId: p.positionId, method: ids.length === 0 ? "vacant" : valid.length > 1 ? "ballot" : "unopposed", electedIds: ids };
    });
    if (!confirm("Declare these results? Each person elected is invited to their role. This can't be undone.")) return;
    const r = await send(`${base}/results`, "POST", { results });
    const d = await r.json();
    if (r.ok) { toast.success(`Results declared. ${d.vacant ? `${d.vacant} position(s) need filling at a special meeting.` : ""}`); load(); } else toast.error(d.error ?? "Failed");
  }

  if (!m) return <p className="text-sm text-slate-500">Loading…</p>;
  const draft = m.status === "draft", noticed = m.status === "noticed", closed = m.status === "held" || m.status === "cancelled";
  return (
    <div className="space-y-5">
      <button className="text-sm underline" onClick={onBack}>← All meetings</button>
      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-xl font-bold">{m.title}</h2><p className="text-sm text-slate-600">{fmt(m.meetingAt)}{m.location ? ` · ${m.location}` : ""}</p>
            <p className="mt-1 text-xs text-slate-500">Nominations close {fmt(m.nominationsCloseAt)} · Attending {rsvps.attending ?? 0} · Apologies {rsvps.apologies ?? 0}</p></div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{STATUS[m.status] ?? m.status}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          {draft && <button className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white" onClick={() => act("send-notice", {}, "Notice sent. Members see the pop-up now.")}>Send notice to all members</button>}
          {noticed && !m.resultsDeclaredAt && <button className="rounded-lg border px-4 py-2" onClick={() => act("run-check", {}, "Eligibility check run. Ineligible nominees are told privately.")}>Run eligibility check</button>}
          {noticed && !m.candidatesPublishedAt && <button className="rounded-lg border px-4 py-2" onClick={() => act("publish-candidates", {}, "Candidate list published")}>Publish candidate list</button>}
          {!closed && <button className="rounded-lg border border-red-300 px-4 py-2 text-red-700" onClick={() => confirm("Cancel this meeting?") && act("cancel", {}, "Meeting cancelled")}>Cancel meeting</button>}
        </div>
      </div>

      {m.positions.length > 0 && (
        <div className={card}>
          <h3 className="text-lg font-bold">Nominations</h3>
          <div className="mt-3 space-y-4">
            {m.positions.map((p) => {
              const list = noms.filter((n) => n.positionId === p.positionId && n.status === "active");
              const valid = list.filter((n) => n.valid);
              return (
                <div key={p.positionId}>
                  <p className="font-medium">{p.title} <span className="text-sm font-normal text-slate-500">· {p.seats} seat{p.seats > 1 ? "s" : ""} · {valid.length} valid, {valid.length === 0 ? "floor nominations needed" : valid.length === 1 ? "unopposed" : "secret ballot"}</span></p>
                  {list.length === 0 ? <p className="text-sm text-slate-500">No nominations yet.</p> : (
                    <ul className="mt-1 divide-y rounded-lg border text-sm">
                      {list.map((n) => (
                        <li key={n.nominationId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                          <span><b>{n.nomineeName}</b> <span className="text-slate-500">nominated by {n.nominatorName}, seconded by {n.seconderName} · {n.route}</span></span>
                          <span className="flex items-center gap-2">
                            <span className={n.consent === "given" ? "text-emerald-700" : "text-amber-700"}>Consent {n.consent}</span>
                            <span className={n.seconded ? "text-emerald-700" : "text-amber-700"}>{n.seconded ? "Seconded" : "Not seconded"}</span>
                            {n.eligible === false && <span className="rounded bg-red-50 px-2 text-red-700">Not eligible{n.reason ? ` · ${REASON[n.reason] ?? n.reason}` : ""}</span>}
                            {n.valid && <span className="rounded bg-emerald-50 px-2 text-emerald-700">Valid</span>}
                            {!closed && <button className="underline" onClick={async () => { await send(`${base}/nominations`, "PATCH", { nominationId: n.nominationId, action: "withdraw" }); load(); }}>Withdraw</button>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          {noticed && !m.resultsDeclaredAt && (
            <div className="mt-5 space-y-3 rounded-xl border bg-slate-50 p-4">
              <h4 className="font-semibold">Record a nomination (paper form or from the floor)</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">Position<select className={input + " mt-1"} value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })}>{m.positions.map((p) => <option key={p.positionId} value={p.positionId}>{p.title}</option>)}</select></label>
                <label className="text-sm font-medium">How<select className={input + " mt-1"} value={form.route} onChange={(e) => setForm({ ...form, route: e.target.value })}><option value="notified">Notified (signed form received)</option><option value="floor">From the floor (at the meeting)</option></select></label>
                <div><p className="mb-1 text-sm font-medium">Nominee</p><PersonPicker value={form.nominee} onChange={(p) => setForm({ ...form, nominee: p })} /></div>
                <div><p className="mb-1 text-sm font-medium">{form.route === "floor" ? "Mover" : "Nominator"}</p><PersonPicker value={form.nominator} onChange={(p) => setForm({ ...form, nominator: p })} /></div>
                <div><p className="mb-1 text-sm font-medium">Seconder</p><PersonPicker value={form.seconder} onChange={(p) => setForm({ ...form, seconder: p })} /></div>
              </div>
              {form.route === "notified" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.signed} onChange={(e) => setForm({ ...form, signed: e.target.checked })} /> The signed form with the nominee&apos;s consent and the seconder&apos;s signature is on file</label>}
              <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white" onClick={addNomination}>Add nomination</button>
            </div>
          )}
        </div>
      )}

      {noticed && !m.resultsDeclaredAt && m.positions.length > 0 && (
        <div className={card}>
          <h3 className="text-lg font-bold">Declare results</h3>
          <p className="text-sm text-slate-500">Term positions are listed first. Choose who was elected for each position; leave it empty if nobody was, and it is declared vacant for a special meeting.</p>
          <div className="mt-3 space-y-3">
            {[...m.positions].sort((a, b) => (b.termYears > 1 ? 1 : 0) - (a.termYears > 1 ? 1 : 0)).map((p) => {
              const valid = noms.filter((n) => n.positionId === p.positionId && n.valid);
              const sel = picks[p.positionId] ?? [];
              return (
                <div key={p.positionId} className="rounded-lg border px-3 py-2 text-sm">
                  <p className="font-medium">{p.title} <span className="font-normal text-slate-500">· {p.seats} seat{p.seats > 1 ? "s" : ""}</span></p>
                  {valid.length === 0 ? <p className="text-slate-500">No valid nominee: vacant unless nominated from the floor.</p> : valid.map((n) => (
                    <label key={n.nominationId} className="mr-4 inline-flex items-center gap-1"><input type="checkbox" checked={sel.includes(n.nomineeId)} onChange={(e) => setPicks({ ...picks, [p.positionId]: e.target.checked ? [...sel, n.nomineeId].slice(0, p.seats) : sel.filter((x) => x !== n.nomineeId) })} />{n.nomineeName}</label>
                  ))}
                </div>
              );
            })}
          </div>
          <button className="mt-4 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white" onClick={declare}>Declare results</button>
        </div>
      )}

      {m.results && (
        <div className={card}>
          <h3 className="text-lg font-bold">Results declared</h3>
          <ul className="mt-2 space-y-1 text-sm">{m.results.map((r) => <li key={r.positionId}><b>{r.title}</b> · {r.method}: {r.elected.length ? r.elected.map((e) => `${e.name ?? e.memberId} (${e.status}${e.error ? `: ${e.error}` : ""})`).join(", ") : "vacant"}</li>)}</ul>
          <p className="mt-2 text-xs text-slate-500">Each person elected has been invited to the role and it starts when they accept. Returning holders carry on to the new term.</p>
        </div>
      )}
    </div>
  );
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [purposes, setPurposes] = useState<Record<string, Purpose>>({});
  const [view, setView] = useState<"list" | "new" | string>("list");
  const [tick, setTick] = useState(0);
  const load = () => setTick((t) => t + 1);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/meetings", { credentials: "include" }).then((r) => (r.ok ? r.json() : { meetings: [] })).then((d) => {
      if (!live) return;
      setMeetings(d.meetings ?? []); setRoles(d.roles ?? []); setPurposes(d.purposes ?? {});
    });
    return () => { live = false; };
  }, [tick]);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pb-12 pt-4 md:px-6">
      <PageHeader eyebrow="Governance" title="Meetings and elections" subtitle="AGMs and special meetings: notice, nominations, eligibility, results and terms"
        aside={view === "list" ? <button className="rounded-lg bg-white/90 px-4 py-2 text-sm font-semibold text-slate-900" onClick={() => setView("new")}>Call a meeting</button> : undefined} />
      {view === "new" ? <><button className="text-sm underline" onClick={() => setView("list")}>← All meetings</button><NewMeeting roles={roles} purposes={purposes} onDone={() => { setView("list"); load(); }} /></>
        : view !== "list" ? <Detail id={view} onBack={() => { setView("list"); load(); }} />
        : meetings === null ? <p className="text-sm text-slate-500">Loading…</p>
        : meetings.length === 0 ? <p className={card + " text-center text-sm text-slate-500"}>No meetings yet. Call your AGM about 60 days out so the notice can go 28 days before.</p>
        : <div className="space-y-3">{meetings.map((m) => (
            <button key={m.meetingId} onClick={() => setView(m.meetingId)} className={card + " flex w-full items-center justify-between gap-3 text-left hover:bg-slate-50"}>
              <span><span className="block font-semibold">{m.title}</span><span className="text-sm text-slate-600">{fmt(m.meetingAt)} · {m.positions.length} position{m.positions.length === 1 ? "" : "s"}</span></span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{STATUS[m.status] ?? m.status}</span>
            </button>))}</div>}
    </div>
  );
}
