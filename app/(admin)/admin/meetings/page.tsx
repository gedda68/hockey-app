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
  results?: { positionId: string; title: string; method: string; elected: { memberId: string; nominationId?: string; name?: string; status: string; error?: string }[] }[];
  minutesUrl?: string; chair?: string; chairId?: string; attendees?: { memberId: string; name: string }[]; apologies?: { memberId: string; name: string }[]; attendance?: number; quorumConfirmed?: boolean; minutesConfirmedAt?: string | null;
  noticeDelivery?: { pending?: boolean; emailed?: number; noEmail?: number; failed?: number };
}
interface Nom { nominationId: string; positionId: string; nomineeId: string; nominee?: { name: string; email?: string; mobile?: string }; nomineeName: string; nominatorName: string; seconderName: string; route: string; consent: string; seconded: boolean; status: string; valid: boolean; eligible: boolean | null; reason: string | null }
interface Vacancy { vacancyId: string; roleKey: string; title: string; formerHolderName: string; reasonCode: string; publicMinutes: string; vacatedOn: string; remainderEnds: string | null; status: string; futureEligibility: string; handoverBy: string }
interface Term { termId: string; roleKey: string; memberName: string; startDate: string; scheduledEndDate: string; endDate: string | null; method: string; isCasualVacancyFill: boolean; endReason: string | null }
interface Due { roleKey: string; title: string; executive: boolean; holders: { name: string; expiresAt: string | null }[]; vacant: boolean; due: boolean }

const REASON: Record<string, string> = { NOT_FINANCIAL: "not a financial member", UNDER_AGE: "under 18", ONE_EXECUTIVE: "already holds an executive role" };
const STATUS: Record<string, string> = { draft: "Draft", noticed: "Notice sent", held: "Held", cancelled: "Cancelled" };
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const send = (url: string, method: string, body: unknown) => fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const card = "rounded-2xl border bg-white p-6 shadow-sm";
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

const toLocalInput = (iso: string) => { const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

function NewMeeting({ roles, purposes, onDone, existing }: { roles: Role[]; purposes: Record<string, Purpose>; onDone: () => void; existing?: Meeting }) {
  const [purpose, setPurpose] = useState(existing?.purpose ?? "agm");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [meetingAt, setMeetingAt] = useState(existing ? toLocalInput(existing.meetingAt) : "");
  const [location, setLocation] = useState(existing?.location ?? "");
  const [onlineLink, setOnlineLink] = useState(existing?.onlineLink ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [quorum, setQuorum] = useState(existing?.quorum ?? 0);
  const [picked, setPicked] = useState<Record<string, { on: boolean; termYears: number; seats: number; remainderEnds: string; vacancyId?: string }>>(
    () => Object.fromEntries((existing?.positions ?? []).map((x) => [x.roleKey, { on: true, termYears: x.termYears, seats: x.seats, remainderEnds: x.remainderEnds ?? "", vacancyId: undefined }])));
  const isEdit = !!existing;
  const locked = existing?.status === "noticed"; // after the notice, positions stay as notified
  const [vacancies, setVacancies] = useState<Vacancy[]>([]);
  const [due, setDue] = useState<Due[]>([]);
  const [busy, setBusy] = useState(false);
  const p = purposes[purpose];

  useEffect(() => {
    if (!meetingAt || purpose !== "agm" || isEdit) return;
    fetch(`/api/admin/meetings/positions-due?meetingAt=${encodeURIComponent(new Date(meetingAt).toISOString())}`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : { positions: [] })).then((d) => {
        setDue(d.positions ?? []);
        setPicked((cur) => { const next = { ...cur }; for (const x of d.positions ?? []) if (x.due && !next[x.roleKey]) next[x.roleKey] = { on: true, termYears: 1, seats: 1, remainderEnds: "" }; return next; });
      }).catch(() => {});
  }, [meetingAt, purpose, isEdit]);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/vacancies", { credentials: "include" }).then((r) => (r.ok ? r.json() : { vacancies: [] })).then((d) => { if (live) setVacancies((d.vacancies ?? []).filter((v: Vacancy) => v.status === "open")); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const dueBy = useMemo(() => new Map(due.map((d) => [d.roleKey, d])), [due]);
  const set = (k: string, patch: Partial<{ on: boolean; termYears: number; seats: number; remainderEnds: string; vacancyId: string }>) =>
    setPicked((c) => ({ ...c, [k]: { ...(c[k] ?? { on: false, termYears: 1, seats: 1, remainderEnds: "" }), ...patch } }));

  async function create() {
    const positions = Object.entries(picked).filter(([, v]) => v.on).map(([roleKey, v]) => ({ roleKey, termYears: v.termYears, seats: v.seats, ...(v.remainderEnds ? { remainderEnds: v.remainderEnds } : {}), ...(v.vacancyId ? { vacancyId: v.vacancyId } : {}) }));
    setBusy(true);
    const at = meetingAt ? new Date(meetingAt).toISOString() : "";
    const r = existing
      ? await send(`/api/admin/meetings/${encodeURIComponent(existing.meetingId)}`, "PATCH", { action: "update", title, meetingAt: at, location, onlineLink, description, quorum, ...(locked ? {} : { positions }) })
      : await send("/api/admin/meetings", "POST", { purpose, title, meetingAt: at, location, onlineLink, description, quorum, positions });
    setBusy(false);
    if (r.ok) { toast.success(existing ? (locked ? "Meeting updated. Members have been emailed the amended notice if the date changed." : "Meeting updated") : "Meeting created. Send the notice when you're ready."); onDone(); } else toast.error((await r.json()).error ?? "Failed");
  }

  return (
    <div className={card + " space-y-4"}>
      <h2 className="text-lg font-bold">{existing ? "Edit meeting" : "Call a meeting"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">What is it for
          <select disabled={!!existing} className={input + " mt-1"} value={purpose} onChange={(e) => setPurpose(e.target.value)}>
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

      <label className="block text-sm font-medium">Quorum (members needed)<input type="number" min={0} className={input + " mt-1 sm:w-40"} value={quorum} onChange={(e) => setQuorum(Number(e.target.value))} /></label>
      {existing && locked && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The notice has gone out, so the positions stay as notified. You can change the title, place, link, business and quorum. Changing the date re-checks the notice period, moves the nomination closing date, and emails members an amended notice.</p>}
      {p?.elects && !locked && (
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Positions to elect</h3>
          <p className="mb-2 text-xs text-slate-500">{purpose === "agm" ? "Positions due are ticked for you: every annual position, plus any whose holder's term ends by this AGM, and anything vacant. A casual fill serves only the rest of the vacated term." : "Choose the vacant position and the date the vacated term ends."}</p>
          {vacancies.length > 0 && (
            <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
              <p className="font-medium text-amber-900">Open vacancies to fill</p>
              {vacancies.map((v) => (
                <label key={v.vacancyId} className="mt-1 flex items-center gap-2">
                  <input type="checkbox" checked={picked[v.roleKey]?.vacancyId === v.vacancyId && !!picked[v.roleKey]?.on} onChange={(e) => set(v.roleKey, { on: e.target.checked, vacancyId: e.target.checked ? v.vacancyId : undefined, remainderEnds: e.target.checked ? (v.remainderEnds ?? "") : "" })} />
                  <span>{v.title} <span className="text-amber-800">· vacated {v.vacatedOn}{v.remainderEnds ? ` · serves the rest of the term to ${v.remainderEnds}` : ""}</span></span>
                </label>
              ))}
            </div>
          )}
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
      <button disabled={busy} onClick={create} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{existing ? "Save changes" : "Create meeting"}</button>
    </div>
  );
}

function Minutes({ id, m, onSaved }: { id: string; m: Meeting; onSaved: () => void }) {
  const [chair, setChair] = useState<Person | null>(m.chairId ? { memberId: m.chairId, name: m.chair ?? m.chairId } : null);
  const [people, setPeople] = useState<Person[]>(m.attendees ?? []);
  const [pk, setPk] = useState(0);
  const [sorry, setSorry] = useState<Person[]>(m.apologies ?? []);
  const [sk, setSk] = useState(0);
  const [f, setF] = useState({ quorumConfirmed: !!m.quorumConfirmed, minutesUrl: m.minutesUrl ?? "", confirmed: !!m.minutesConfirmedAt });
  const [text, setText] = useState("");
  const base = `/api/admin/meetings/${encodeURIComponent(id)}`;
  async function save() {
    const r = await send(base, "PATCH", { action: "set-minutes", ...f, chairId: chair?.memberId ?? "", attendeeIds: people.map((p) => p.memberId), apologyIds: sorry.map((p) => p.memberId) });
    if (r.ok) { toast.success("Minutes record saved"); onSaved(); } else toast.error((await r.json()).error ?? "Failed");
  }
  const present = new Set([...people.map((p) => p.memberId), ...(chair ? [chair.memberId] : [])]).size;
  function addPerson(p: Person | null) {
    if (!p) return;
    if (people.some((x) => x.memberId === p.memberId)) toast.info(`${p.name} is already listed`);
    else if (p.current === false) toast.error(`${p.name} is not a current, active member`);
    else if (sorry.some((x) => x.memberId === p.memberId)) toast.error(`${p.name} is listed as an apology`);
    else setPeople([...people, p]);
    setPk(pk + 1);
  }
  function addApology(p: Person | null) {
    if (!p) return;
    if (sorry.some((x) => x.memberId === p.memberId)) toast.info(`${p.name} is already listed`);
    else if (p.current === false) toast.error(`${p.name} is not a current, active member`);
    else if (people.some((x) => x.memberId === p.memberId) || chair?.memberId === p.memberId) toast.error(`${p.name} is listed as present`);
    else setSorry([...sorry, p]);
    setSk(sk + 1);
  }
  async function extract() {
    const r = await fetch(`${base}/minutes`, { credentials: "include" });
    if (r.ok) setText((await r.json()).text); else toast.error("Couldn't build the minutes");
  }
  return (
    <div className={card + " space-y-3"}>
      <h3 className="text-lg font-bold">Minutes and records</h3>
      <p className="text-sm text-slate-500">The minutes stay a document; this holds who chaired, attendance and quorum, and links the signed PDF. Disciplinary details never go in the minutes.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><p className="mb-1 text-sm font-medium">Chair (current member)</p><PersonPicker meetingId={id} value={chair} onChange={setChair} />{!chair && m.chair && !m.chairId && <p className="mt-1 text-xs text-amber-700">Previously entered as &quot;{m.chair}&quot;. Choose the member to replace it.</p>}</div>
        <div className="text-sm font-medium">Members present<p className="mt-1 rounded-lg bg-slate-100 px-3 py-2 text-base font-semibold">{present}{m.quorum ? <span className={"ml-2 text-xs font-medium " + (present >= m.quorum ? "text-emerald-700" : "text-amber-700")}>{present >= m.quorum ? `quorum of ${m.quorum} met` : `quorum of ${m.quorum} not met`}</span> : null}</p></div>
        {!m.quorum && <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={f.quorumConfirmed} onChange={(e) => setF({ ...f, quorumConfirmed: e.target.checked })} /> Quorum confirmed</label>}
      </div>
      <div>
        <p className="mb-1 text-sm font-medium">Add attendees (current members; the Chair is counted automatically)</p>
        <div className="max-w-md"><PersonPicker key={pk} meetingId={id} value={null} onChange={addPerson} placeholder="Type a name or member number, pick to add…" /></div>
        {people.length > 0 && (
          <ul className="mt-2 flex max-h-48 flex-wrap gap-1.5 overflow-auto">
            {people.map((p) => <li key={p.memberId} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs">{p.name}<button type="button" aria-label={`Remove ${p.name}`} className="text-slate-500 hover:text-red-600" onClick={() => setPeople(people.filter((x) => x.memberId !== p.memberId))}>×</button></li>)}
          </ul>)}
      </div>
      <div>
        <p className="mb-1 text-sm font-medium">Apologies ({sorry.length}) <span className="font-normal text-slate-500">current members who sent apologies</span></p>
        <div className="max-w-md"><PersonPicker key={sk} meetingId={id} value={null} onChange={addApology} placeholder="Type a name or member number, pick to add…" /></div>
        {sorry.length > 0 && (
          <ul className="mt-2 flex max-h-48 flex-wrap gap-1.5 overflow-auto">
            {sorry.map((p) => <li key={p.memberId} className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs">{p.name}<button type="button" aria-label={`Remove ${p.name}`} className="text-slate-500 hover:text-red-600" onClick={() => setSorry(sorry.filter((x) => x.memberId !== p.memberId))}>×</button></li>)}
          </ul>)}
      </div>
      <label className="block text-sm font-medium">Link to the signed minutes (PDF)<input className={input + " mt-1"} placeholder="https://…" value={f.minutesUrl} onChange={(e) => setF({ ...f, minutesUrl: e.target.value })} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.confirmed} onChange={(e) => setF({ ...f, confirmed: e.target.checked })} /> Confirmed at the next equivalent meeting and signed by the Chair</label>
      <div className="flex gap-2"><button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white" onClick={save}>Save</button><button className="rounded-lg border px-4 py-2 text-sm" onClick={extract}>Build the minutes extract</button></div>
      {text && <textarea readOnly className={input + " h-56 font-mono text-xs"} value={text} onFocus={(e) => e.currentTarget.select()} />}
    </div>
  );
}

function Detail({ id, onBack, roles, purposes }: { id: string; onBack: () => void; roles: Role[]; purposes: Record<string, Purpose> }) {
  const [editing, setEditing] = useState(false);
  const [m, setM] = useState<Meeting | null>(null);
  const [noms, setNoms] = useState<Nom[]>([]);
  const [rsvps, setRsvps] = useState<Record<string, number>>({});
  const [form, setForm] = useState<{ positionId: string; nominee: Person | null; nominator: Person | null; seconder: Person | null; route: string; signed: boolean }>({ positionId: "", nominee: null, nominator: null, seconder: null, route: "notified", signed: true });
  const [fresh, setFresh] = useState({ on: false, name: "", email: "", mobile: "", dob: "" });
  const [link, setLink] = useState<Record<string, Person | null>>({});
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
    }).catch(() => { /* network blip: keep what is shown */ });
    return () => { live = false; };
  }, [base, tick]);

  async function act(action: string, extra: Record<string, unknown> = {}, ok?: string) {
    const r = await send(base, "PATCH", { action, ...extra });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { toast.success(ok ?? "Done"); if (action === "run-check") toast.message(`${d.checked} checked, ${d.ineligible} not eligible`); load(); } else toast.error(d.error ?? "Failed");
  }
  async function addNomination() {
    const { nominee, nominator, seconder } = form;
    if ((!fresh.on && !nominee) || !nominator || !seconder) { toast.error("Choose the nominee, nominator and seconder"); return; }
    const who = fresh.on ? { newPerson: { name: fresh.name, email: fresh.email, mobile: fresh.mobile, dateOfBirth: fresh.dob } } : { nomineeId: nominee!.memberId };
    const r = await send(`${base}/nominations`, "POST", { positionId: form.positionId, ...who, nominatorId: nominator.memberId, seconderId: seconder.memberId, route: form.route, signedForm: form.signed });
    const d = await r.json();
    if (!r.ok) { toast.error(d.error ?? "Failed"); return; }
    if (d.nomination.eligible === false) toast.error(`Not eligible${d.nomination.reason ? `: ${REASON[d.nomination.reason] ?? d.nomination.reason}` : ""}. Rule them out without stating a reason publicly.`);
    else toast.success("Nomination recorded");
    setForm((f) => ({ ...f, nominee: null, nominator: null, seconder: null })); setFresh({ on: false, name: "", email: "", mobile: "", dob: "" }); load();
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
    if (r.ok) { toast.success(`Results declared.${d.vacant ? ` ${d.vacant} position(s) need filling at a special meeting.` : ""}${d.needMembership ? ` ${d.needMembership} elected ${d.needMembership === 1 ? "person needs" : "people need"} to join the club first.` : ""}`); load(); } else toast.error(d.error ?? "Failed");
  }

  if (!m) return <p className="text-sm text-slate-500">Loading…</p>;
  if (editing) return <div className="space-y-4"><button className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold shadow-sm hover:bg-slate-50" onClick={() => setEditing(false)}>← Back to the meeting</button><NewMeeting roles={roles} purposes={purposes} existing={m} onDone={() => { setEditing(false); load(); }} /></div>;
  const draft = m.status === "draft", noticed = m.status === "noticed", closed = m.status === "held" || m.status === "cancelled";
  return (
    <div className="space-y-5">
      <button className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold shadow-sm hover:bg-slate-50" onClick={onBack}>← Back to meetings list</button>
      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-xl font-bold">{m.title}</h2><p className="text-sm text-slate-600">{fmt(m.meetingAt)}{m.location ? ` · ${m.location}` : ""}</p>
            <p className="mt-1 text-xs text-slate-500">Nominations close {fmt(m.nominationsCloseAt)} · Attending {rsvps.attending ?? 0} · Apologies {rsvps.apologies ?? 0}</p>
            {m.noticeDelivery && <p className="mt-1 text-xs text-slate-500">{m.noticeDelivery.pending ? "Notice is being emailed to members…" : `Notice emailed to ${m.noticeDelivery.emailed ?? 0} members${m.noticeDelivery.noEmail ? ` · ${m.noticeDelivery.noEmail} have no email address` : ""}${m.noticeDelivery.failed ? ` · ${m.noticeDelivery.failed} failed` : ""}. SMS, WhatsApp and push went to members who have them on.`}</p>}</div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold">{STATUS[m.status] ?? m.status}</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          {draft && <button className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white" onClick={() => act("send-notice", {}, "Notice sent. Members see the pop-up now.")}>Send notice to all members</button>}
          {noticed && !m.resultsDeclaredAt && <button className="rounded-lg border px-4 py-2" onClick={() => act("run-check", {}, "Eligibility check run. Ineligible nominees are told privately.")}>Run eligibility check</button>}
          {noticed && !m.candidatesPublishedAt && <button className="rounded-lg border px-4 py-2" onClick={() => act("publish-candidates", {}, "Candidate list published")}>Publish candidate list</button>}
          {!closed && !m.resultsDeclaredAt && <button className="rounded-lg border px-4 py-2" onClick={() => setEditing(true)}>Edit meeting</button>}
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
                          <span><b>{n.nomineeName}</b>{!n.nomineeId && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-900">not a member yet</span>} <span className="text-slate-500">nominated by {n.nominatorName}, seconded by {n.seconderName} · {n.route}</span></span>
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

          {(draft || noticed) && !m.resultsDeclaredAt && (
            <div className="mt-5 space-y-3 rounded-xl border bg-slate-50 p-4">
              <h4 className="font-semibold">Record a nomination (paper form{draft ? "" : " or from the floor"})</h4>
              {draft && <p className="text-xs text-slate-500">The notice hasn&apos;t gone out, so members can&apos;t nominate yet. You can log forms that arrive early; they are checked again when you run the eligibility check.</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">Position<select className={input + " mt-1"} value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })}>{m.positions.map((p) => <option key={p.positionId} value={p.positionId}>{p.title}</option>)}</select></label>
                <label className="text-sm font-medium">How<select className={input + " mt-1"} value={form.route} onChange={(e) => setForm({ ...form, route: e.target.value })}><option value="notified">Notified (signed form received)</option>{!draft && <option value="floor">From the floor (at the meeting)</option>}</select></label>
                <div>
                  <p className="mb-1 flex items-center justify-between text-sm font-medium">Nominee
                    <span className="text-xs font-normal">
                      <button type="button" className={fresh.on ? "text-slate-500 underline" : "font-semibold"} onClick={() => setFresh({ ...fresh, on: false })}>Current member</button>{" · "}
                      <button type="button" className={fresh.on ? "font-semibold" : "text-slate-500 underline"} onClick={() => setFresh({ ...fresh, on: true })}>New person</button></span></p>
                  {fresh.on ? (
                    <div className="space-y-2 rounded-lg border border-dashed p-3">
                      <input autoComplete="off" className={input} placeholder="Full name" value={fresh.name} onChange={(e) => setFresh({ ...fresh, name: e.target.value })} />
                      <div className="grid grid-cols-2 gap-2">
                        <input autoComplete="off" className={input} placeholder="Email" value={fresh.email} onChange={(e) => setFresh({ ...fresh, email: e.target.value })} />
                        <input autoComplete="off" className={input} placeholder="Mobile" value={fresh.mobile} onChange={(e) => setFresh({ ...fresh, mobile: e.target.value })} />
                      </div>
                      <label className="block text-xs text-slate-600">Date of birth (checked for 18+ on executive roles)<input type="date" className={input + " mt-1"} value={fresh.dob} onChange={(e) => setFresh({ ...fresh, dob: e.target.value })} /></label>
                      <p className="text-xs text-slate-500">Not a member yet. If elected, they must join the club and pay before they take the role.</p>
                    </div>
                  ) : <PersonPicker meetingId={m.meetingId} value={form.nominee} onChange={(p) => setForm({ ...form, nominee: p })} />}
                </div>
                <div><p className="mb-1 text-sm font-medium">{form.route === "floor" ? "Mover" : "Nominator"} (current member)</p><PersonPicker meetingId={m.meetingId} value={form.nominator} onChange={(p) => setForm({ ...form, nominator: p })} /></div>
                <div><p className="mb-1 text-sm font-medium">Seconder (current member)</p><PersonPicker meetingId={m.meetingId} value={form.seconder} onChange={(p) => setForm({ ...form, seconder: p })} /></div>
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
                    <label key={n.nominationId} className="mr-4 inline-flex items-center gap-1"><input type="checkbox" checked={sel.includes(n.nomineeId || `nom:${n.nominationId}`)} onChange={(e) => { const key = n.nomineeId || `nom:${n.nominationId}`; setPicks({ ...picks, [p.positionId]: e.target.checked ? [...sel, key].slice(0, p.seats) : sel.filter((x) => x !== key) }); }} />{n.nomineeName}{!n.nomineeId ? " (not a member yet)" : ""}</label>
                  ))}
                </div>
              );
            })}
          </div>
          <button className="mt-4 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white" onClick={declare}>Declare results</button>
        </div>
      )}

      {(noticed || m.status === "held") && <Minutes id={id} m={m} onSaved={load} />}

      {m.results && (
        <div className={card}>
          <h3 className="text-lg font-bold">Results declared</h3>
          <ul className="mt-2 space-y-1 text-sm">{m.results.map((r) => <li key={r.positionId}><b>{r.title}</b> · {r.method}: {r.elected.length ? r.elected.map((e) => `${e.name ?? e.memberId} (${e.status}${e.error ? `: ${e.error}` : ""})`).join(", ") : "vacant"}</li>)}</ul>
          {m.results.flatMap((r) => r.elected.filter((e) => e.status === "needs-membership").map((e) => (
            <div key={e.nominationId} className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
              <p><b>{e.name}</b> was elected {r.title} but isn&apos;t a member yet. They need to join the club and pay, then link their membership here to give them the role.</p>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <div className="w-64"><PersonPicker meetingId={m.meetingId} value={link[e.nominationId!] ?? null} onChange={(p) => setLink({ ...link, [e.nominationId!]: p })} placeholder="Find their new membership…" /></div>
                <button className="rounded-lg bg-slate-900 px-4 py-2 text-white" onClick={async () => {
                  const who = link[e.nominationId!];
                  if (!who) { toast.error("Find their membership first"); return; }
                  const res = await send(`${base}/results/complete`, "POST", { nominationId: e.nominationId, memberId: who.memberId });
                  const d = await res.json(); if (res.ok) { toast.success("Role offered. They accept it from My Appointments."); load(); } else toast.error(d.error ?? "Failed");
                }}>Give them the role</button>
              </div>
            </div>)))}
          <p className="mt-2 text-xs text-slate-500">Each person elected has been invited to the role and it starts when they accept. Returning holders carry on to the new term.</p>
        </div>
      )}
    </div>
  );
}

const REASONS: Record<string, string> = { WORK: "Work commitments", FAMILY: "Family or personal reasons", HEALTH: "Health", CLUB: "Changed club", MOVED: "Moved city or region", MEMBERSHIP: "Membership lapsed", DECEASED: "Deceased", OTHER: "Other (short note required)", DISCIPLINARY: "Removed after a disciplinary finding" };

function Vacancies() {
  const [list, setList] = useState<Vacancy[] | null>(null);
  const [holders, setHolders] = useState<{ key: string; roleKey: string; memberId: string; label: string }[]>([]);
  const [tick, setTick] = useState(0);
  const [f, setF] = useState({ holder: "", reasonCode: "WORK", vacatedOn: "", note: "" });
  const [d, setD] = useState({ findingDate: "", constitutionClause: "", reason: "", decisionBy: "", memberNotifiedDate: "", appealLodged: false, appealOutcome: "" });
  useEffect(() => {
    let live = true;
    Promise.all([
      fetch("/api/admin/vacancies", { credentials: "include" }).then((r) => (r.ok ? r.json() : { vacancies: [] })),
      fetch("/api/admin/meetings/positions-due", { credentials: "include" }).then((r) => (r.ok ? r.json() : { positions: [] })),
    ]).then(([v, p]) => {
      if (!live) return;
      setList(v.vacancies ?? []);
      setHolders((p.positions ?? []).flatMap((x: { roleKey: string; title: string; holders: { memberId: string; name: string }[] }) => x.holders.map((h) => ({ key: `${x.roleKey}|${h.memberId}`, roleKey: x.roleKey, memberId: h.memberId, label: `${x.title}: ${h.name}` }))));
    }).catch(() => {});
    return () => { live = false; };
  }, [tick]);
  async function record() {
    const h = holders.find((x) => x.key === f.holder);
    if (!h) { toast.error("Choose the position holder"); return; }
    const body: Record<string, unknown> = { memberId: h.memberId, roleKey: h.roleKey, reasonCode: f.reasonCode, vacatedOn: f.vacatedOn, note: f.note };
    if (f.reasonCode === "DISCIPLINARY") body.disciplinary = { findingDate: d.findingDate, constitutionClause: d.constitutionClause, reason: d.reason, decisionBy: d.decisionBy, memberNotifiedDate: d.memberNotifiedDate, appeal: { lodged: d.appealLodged, outcome: d.appealOutcome } };
    const r = await send("/api/admin/vacancies", "POST", body);
    if (r.ok) { toast.success("Vacancy recorded. Fill it at a special meeting."); setF({ holder: "", reasonCode: "WORK", vacatedOn: "", note: "" }); setTick((t) => t + 1); } else toast.error((await r.json()).error ?? "Failed");
  }
  return (
    <div className="space-y-5">
      <div className={card + " space-y-3"}>
        <h2 className="text-lg font-bold">Record a vacancy</h2>
        <p className="text-sm text-slate-500">Every vacancy needs a date and a reason before it is refilled. The holder&apos;s role ends on that date. Public minutes show only the wording below the reason.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Position holder<select className={input + " mt-1"} value={f.holder} onChange={(e) => setF({ ...f, holder: e.target.value })}><option value="">Choose…</option>{holders.map((h) => <option key={h.key} value={h.key}>{h.label}</option>)}</select></label>
          <label className="text-sm font-medium">Date vacated<input type="date" className={input + " mt-1"} value={f.vacatedOn} onChange={(e) => setF({ ...f, vacatedOn: e.target.value })} /></label>
          <label className="text-sm font-medium">Reason<select className={input + " mt-1"} value={f.reasonCode} onChange={(e) => setF({ ...f, reasonCode: e.target.value })}>{Object.entries(REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {f.reasonCode !== "DISCIPLINARY" && <label className="text-sm font-medium">Short note{f.reasonCode === "OTHER" ? " (required)" : ""}<input className={input + " mt-1"} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>}
        </div>
        {f.reasonCode === "DISCIPLINARY" && (
          <div className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-900">This writes a confidential Disciplinary Register entry and makes the person permanently ineligible for any position. Only the President, Secretary or Member Protection Officer can do this. Run the constitution&apos;s disciplinary process first.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Date of the finding<input type="date" className={input + " mt-1"} value={d.findingDate} onChange={(e) => setD({ ...d, findingDate: e.target.value })} /></label>
              <label className="text-sm font-medium">Constitution clause<input className={input + " mt-1"} value={d.constitutionClause} onChange={(e) => setD({ ...d, constitutionClause: e.target.value })} /></label>
              <label className="text-sm font-medium">Decision made by<input className={input + " mt-1"} placeholder="e.g. Disciplinary Committee" value={d.decisionBy} onChange={(e) => setD({ ...d, decisionBy: e.target.value })} /></label>
              <label className="text-sm font-medium">Member told in writing on<input type="date" className={input + " mt-1"} value={d.memberNotifiedDate} onChange={(e) => setD({ ...d, memberNotifiedDate: e.target.value })} /></label>
            </div>
            <label className="block text-sm font-medium">Factual description of the reason<textarea rows={3} className={input + " mt-1"} value={d.reason} onChange={(e) => setD({ ...d, reason: e.target.value })} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.appealLodged} onChange={(e) => setD({ ...d, appealLodged: e.target.checked })} /> An appeal was lodged</label>
            {d.appealLodged && <label className="block text-sm font-medium">Appeal outcome<input className={input + " mt-1"} value={d.appealOutcome} onChange={(e) => setD({ ...d, appealOutcome: e.target.value })} /></label>}
          </div>
        )}
        <button className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white" onClick={record}>Record vacancy</button>
      </div>
      <div className={card}>
        <h2 className="text-lg font-bold">Vacancies</h2>
        {list === null ? <p className="text-sm text-slate-500">Loading…</p> : list.length === 0 ? <p className="text-sm text-slate-500">No vacancies recorded.</p> : (
          <ul className="mt-2 divide-y text-sm">{list.map((v) => (
            <li key={v.vacancyId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><b>{v.title}</b> <span className="text-slate-500">· {v.publicMinutes.replace(`${v.title}: `, "")} · vacated {v.vacatedOn}{v.remainderEnds ? ` · rest of term to ${v.remainderEnds}` : ""} · handover due {v.handoverBy}</span></span>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${v.status === "open" ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>{v.status === "open" ? "Open: call a special meeting" : "Filled"}</span>
            </li>))}</ul>
        )}
      </div>
    </div>
  );
}

function History() {
  const [terms, setTerms] = useState<Term[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/position-terms", { credentials: "include" }).then((r) => (r.ok ? r.json() : { terms: [] })).then((d) => { if (live) setTerms(d.terms ?? []); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const day = (s?: string | null) => (s ? s.slice(0, 10) : "");
  return (
    <div className={card}>
      <h2 className="text-lg font-bold">Position history</h2>
      <p className="text-sm text-slate-500">Who held each position, from when to when. Records are never overwritten.</p>
      {terms === null ? <p className="mt-2 text-sm text-slate-500">Loading…</p> : terms.length === 0 ? <p className="mt-2 text-sm text-slate-500">No terms recorded yet. They are created when results are declared.</p> : (
        <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="text-xs uppercase text-slate-500"><tr><th className="py-2 pr-4">Position</th><th className="pr-4">Held by</th><th className="pr-4">From</th><th className="pr-4">To</th><th className="pr-4">How</th><th>Ended</th></tr></thead>
          <tbody className="divide-y">{terms.map((t) => (
            <tr key={t.termId}><td className="py-2 pr-4">{t.roleKey.split(":")[1]?.replace(/-/g, " ")}</td><td className="pr-4">{t.memberName}</td><td className="pr-4">{day(t.startDate)}</td><td className="pr-4">{day(t.endDate ?? t.scheduledEndDate)}{t.endDate ? "" : " (scheduled)"}</td><td className="pr-4">{t.method}{t.isCasualVacancyFill ? " · casual fill" : ""}</td><td>{t.endReason ? (REASONS[t.endReason] ?? t.endReason.replace("_", " ").toLowerCase()) : "Current"}</td></tr>))}</tbody></table></div>
      )}
    </div>
  );
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[] | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [purposes, setPurposes] = useState<Record<string, Purpose>>({});
  const [view, setView] = useState<"list" | "new" | string>("list");
  const [tab, setTab] = useState<"meetings" | "vacancies" | "history">("meetings");
  const [tick, setTick] = useState(0);
  const load = () => setTick((t) => t + 1);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/meetings", { credentials: "include" }).then((r) => (r.ok ? r.json() : { meetings: [] })).then((d) => {
      if (!live) return;
      setMeetings(d.meetings ?? []); setRoles(d.roles ?? []); setPurposes(d.purposes ?? {});
    }).catch(() => {});
    return () => { live = false; };
  }, [tick]);
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pb-12 pt-4 md:px-6">
      <PageHeader eyebrow="Governance" title="Meetings and elections" subtitle="AGMs and special meetings: notice, nominations, eligibility, results and terms"
        aside={view === "list" && tab === "meetings" ? <button className="rounded-lg bg-white/90 px-4 py-2 text-sm font-semibold text-slate-900" onClick={() => setView("new")}>Call a meeting</button> : undefined} />
      {view === "list" && (
        <div className="flex gap-2 text-sm">
          {([["meetings", "Meetings"], ["vacancies", "Vacancies"], ["history", "Position history"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-full px-4 py-1.5 font-medium ${tab === k ? "bg-slate-900 text-white" : "border bg-white"}`}>{l}</button>))}
        </div>
      )}
      {view === "list" && tab === "vacancies" ? <Vacancies /> : view === "list" && tab === "history" ? <History />
        : view === "new" ? <><button className="text-sm underline" onClick={() => setView("list")}>← All meetings</button><NewMeeting roles={roles} purposes={purposes} onDone={() => { setView("list"); load(); }} /></>
        : view !== "list" ? <Detail id={view} roles={roles} purposes={purposes} onBack={() => { setView("list"); load(); }} />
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
