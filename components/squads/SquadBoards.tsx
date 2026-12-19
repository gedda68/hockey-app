// Drag and drop boards for squads.
//   TrainingBoardView: a club's weekly teams. Drag players from the squad into each team's players or reserves; players who have
//   marked themselves unavailable are set aside and can't be placed. A team is a full side with 11 to 18 players and 1 or 2 goalkeepers.
//   RepBoardView: a rep squad's trial rounds. Drag players between "staying in" and "cut" before the round is confirmed.
// Every card also has a "Move to" menu, so the boards work with a keyboard and on a phone.
"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useEffect, useMemo, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { MAX_KEEPERS, MAX_TEAM, MIN_FINAL, current, type Pool } from "@/lib/squads/rules";
import { addTeam, boardFromPicks, moveTo, poolOf, removeTeam, slotId, teamStatus, toPayload, whereIs, type TrainingBoard } from "@/lib/squads/board";

const btn = "rounded-xl px-4 py-2 text-sm font-black disabled:opacity-50";
const field = "rounded-xl border-2 border-slate-200 bg-white p-2 text-sm font-semibold";
const mondayOf = (d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const CHIP = { empty: "bg-slate-100 text-slate-600", building: "bg-amber-100 text-amber-800", ready: "bg-emerald-100 text-emerald-800", problem: "bg-red-100 text-red-800" } as const;

function useSensorsSet() {
  return useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }), useSensor(KeyboardSensor));
}

function Zone({ id, title, hint, children, tone = "bg-slate-50" }: { id: string; title: string; hint?: string; children: React.ReactNode; tone?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`min-h-[96px] rounded-xl border-2 border-dashed p-2 transition-colors ${isOver ? "border-sky-500 bg-sky-50" : `border-slate-200 ${tone}`}`}>
      <p className="mb-1 text-[11px] font-black uppercase tracking-wide text-slate-500">{title}{hint ? <span className="ml-1 font-semibold normal-case text-slate-400">{hint}</span> : null}</p>
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  );
}

function Card({ id, name, keeper, note, away, options, onMove, onKeeper, busy }: { id: string; name: string; keeper: boolean; note?: string; away?: boolean; options: { value: string; label: string }[]; onMove: (to: string) => void; onKeeper?: (v: boolean) => void; busy?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id, disabled: away });
  return (
    <div ref={setNodeRef} style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)`, zIndex: 20 } : undefined} className={`flex items-center gap-2 rounded-lg border bg-white px-2 py-1.5 text-sm shadow-sm ${isDragging ? "opacity-80 ring-2 ring-sky-400" : ""} ${away ? "border-amber-200 bg-amber-50" : "border-slate-200"}`}>
      {!away && <button type="button" aria-label={`Drag ${name}`} className="cursor-grab touch-none select-none text-slate-400 active:cursor-grabbing" {...listeners} {...attributes}>⠿</button>}
      <span className="min-w-0 flex-1"><span className="block truncate font-bold text-slate-800">{name}</span>{note && <span className="block truncate text-[11px] font-semibold text-amber-700">{note}</span>}</span>
      {onKeeper && <label className="flex items-center gap-1 text-[11px] font-black text-slate-500"><input type="checkbox" disabled={busy} checked={keeper} onChange={(e) => onKeeper(e.target.checked)} />GK</label>}
      {options.length > 0 && !away && (
        <select aria-label={`Move ${name} to`} className="max-w-[7.5rem] rounded border border-slate-200 bg-white text-[11px] font-bold" value="" onChange={(e) => { if (e.target.value) onMove(e.target.value); }}>
          <option value="">Move to…</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </div>
  );
}

async function call(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, credentials: "include", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, d };
}

export function TrainingBoardView({ pool, onSaved }: { pool: Pool; onSaved: (p: Pool) => void }) {
  const [week, setWeek] = useState(mondayOf());
  const [board, setBoard] = useState<TrainingBoard>({ teams: [] });
  const [away, setAway] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [newTeam, setNewTeam] = useState("");
  const [maxTeam, setMaxTeam] = useState("");
  const [maxRes, setMaxRes] = useState("");
  const sensors = useSensorsSet();
  const people = useMemo(() => new Map(pool.players.map((p) => [p.memberId, p])), [pool.players]);
  const awaySet = useMemo(() => new Set(Object.keys(away)), [away]);

  useEffect(() => {
    let live = true;
    (async () => {
      const { ok, d } = await call(`/api/admin/squad-pools/${pool.poolId}?week=${week}`, "GET");
      if (!live) return;
      if (!ok) { setMsg({ ok: false, text: d.error || "Couldn't load the week" }); return; }
      setAway(d.unavailable ?? {});
      setBoard(boardFromPicks(d.pool, week, new Set(Object.keys(d.unavailable ?? {}))));
      setDirty(false);
    })();
    return () => { live = false; };
  }, [pool.poolId, week]);

  const keeperOf = (id: string) => !!people.get(id)?.keeper;
  const saved = pool.picks.filter((k) => k.weekOf === week);
  const isNamed = saved.length > 0 && saved.every((k) => k.status !== "draft") && !dirty;
  const pooled = poolOf(pool, board, awaySet);
  const inSquad = new Set(current(pool).memberIds);
  const awayList = [...inSquad].filter((id) => awaySet.has(id));
  const moves = (id: string) => [{ value: "pool", label: "Back to squad" }, ...board.teams.flatMap((t, n) => [{ value: slotId(n, "p"), label: `${t.name}: player` }, { value: slotId(n, "r"), label: `${t.name}: reserve` }])].filter((o) => o.value !== whereIs(board, id));

  const move = (id: string, to: string) => {
    const r = moveTo(board, id, to, awaySet);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setMsg(null); setBoard(r.board); setDirty(true);
  };
  const onDragEnd = (e: DragEndEvent) => { if (e.over) move(String(e.active.id), String(e.over.id)); };

  const save = async (name: boolean) => {
    if (name && !(await askConfirm("Name these teams? The players and reserves will be told."))) return;
    setBusy(true); setMsg(null);
    const { ok, d } = await call(`/api/admin/squad-pools/${pool.poolId}`, "PATCH", { action: "week", weekOf: week, teams: toPayload(board), name, maxTeam: maxTeam || undefined, maxReserves: maxRes || undefined });
    setBusy(false);
    if (!ok) { setMsg({ ok: false, text: d.error || "That didn't work." }); return; }
    setMsg({ ok: true, text: name ? "Teams named. Players have been told." : "Draft saved." });
    onSaved(d.pool); setDirty(false);
  };
  const keeper = async (id: string, v: boolean) => {
    setBusy(true);
    const { ok, d } = await call(`/api/admin/squad-pools/${pool.poolId}`, "PATCH", { action: "keeper", memberId: id, keeper: v });
    setBusy(false);
    if (ok) onSaved(d.pool); else setMsg({ ok: false, text: d.error || "That didn't work." });
  };
  const cap = Math.min(Number(maxTeam) || MAX_TEAM, MAX_TEAM);
  const resLimit = Number(maxRes) || null;
  const card = (id: string, extra?: { away?: boolean }) => (
    <Card key={id} id={id} name={people.get(id)?.name ?? id} keeper={keeperOf(id)} away={extra?.away} note={extra?.away ? away[id] : undefined} options={moves(id)} onMove={(to) => move(id, to)} onKeeper={(v) => void keeper(id, v)} busy={busy} />
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-black text-slate-600">Week starting (Monday)<input type="date" className={`${field} block`} value={week} onChange={(e) => setWeek(e.target.value)} /></label>
        <label className="text-xs font-black text-slate-600">Team limit<input className={`${field} block w-24`} inputMode="numeric" placeholder="18" value={maxTeam} onChange={(e) => setMaxTeam(e.target.value)} /></label>
        <label className="text-xs font-black text-slate-600">Reserves per team<input className={`${field} block w-24`} inputMode="numeric" placeholder="any" value={maxRes} onChange={(e) => setMaxRes(e.target.value)} /></label>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); setBoard(addTeam(board, newTeam)); setNewTeam(""); setDirty(true); }}>
          <label className="text-xs font-black text-slate-600">Add a team<input className={`${field} block w-44`} placeholder="Division 1" value={newTeam} onChange={(e) => setNewTeam(e.target.value)} /></label>
          <button className={`${btn} border-2 border-slate-300 text-slate-700`} disabled={!newTeam.trim()}>Add</button>
        </form>
      </div>
      {msg && <p role="status" className={`rounded-xl p-2 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}

      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="space-y-3">
            <Zone id="pool" title={`In the squad (${pooled.length})`} hint="not picked yet">{pooled.map((id) => card(id))}</Zone>
            {awayList.length > 0 && <Zone id="away" title={`Unavailable this weekend (${awayList.length})`} tone="bg-amber-50/50">{awayList.map((id) => card(id, { away: true }))}</Zone>}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {board.teams.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm font-semibold text-slate-500 md:col-span-2">Add a team, then drag players into it.</p>}
            {board.teams.map((t, n) => {
              const s = teamStatus(t, keeperOf, cap);
              const over = resLimit !== null && t.reserves.length > resLimit;
              return (
                <div key={`${t.name}-${n}`} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-black text-slate-900">{t.name}</h4>
                    <button type="button" className="text-[11px] font-black text-slate-400 hover:text-red-600" onClick={() => { setBoard(removeTeam(board, n)); setDirty(true); }}>Remove</button>
                  </div>
                  <div className="flex flex-wrap gap-1 text-[11px] font-black">
                    <span className={`rounded-full px-2 py-0.5 ${CHIP[s.level]}`}>{s.players} {s.players === 1 ? "player" : "players"} · {s.keepers} GK{s.keepers === 1 ? "" : "s"}</span>
                    {s.notes.map((x) => <span key={x} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{x}</span>)}
                    {s.level === "ready" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">Full side</span>}
                    {over && <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-800">Too many reserves</span>}
                  </div>
                  <Zone id={slotId(n, "p")} title="Team" hint={`${MIN_FINAL} to ${cap}, 1 to ${MAX_KEEPERS} goalkeepers`}>{t.players.map((id) => card(id))}</Zone>
                  <Zone id={slotId(n, "r")} title={`Reserves (${t.reserves.length}${resLimit ? ` of ${resLimit}` : ""})`}>{t.reserves.map((id) => card(id))}</Zone>
                </div>
              );
            })}
          </div>
        </div>
      </DndContext>

      <div className="flex flex-wrap items-center gap-2">
        <button className={`${btn} border-2 border-slate-300 text-slate-700`} disabled={busy || !dirty} onClick={() => void save(false)}>Save draft</button>
        <button className={`${btn} bg-emerald-600 text-white`} disabled={busy || board.teams.length === 0} onClick={() => void save(true)}>Name teams and tell players</button>
        <span className="text-xs font-bold text-slate-500">{dirty ? "Unsaved changes" : isNamed ? "Named" : saved.length ? "Draft saved" : ""}</span>
      </div>
    </div>
  );
}

export function RepBoardView({ pool, onSaved }: { pool: Pool; onSaved: (p: Pool) => void }) {
  const st = current(pool);
  const candidates = useMemo(() => (st.index === 0 ? pool.players.map((p) => p.memberId) : pool.stages[st.index - 1].memberIds), [pool, st.index]);
  const [inIds, setIn] = useState<string[]>(st.memberIds);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const sensors = useSensorsSet();
  const people = useMemo(() => new Map(pool.players.map((p) => [p.memberId, p])), [pool.players]);
  const outIds = candidates.filter((id) => !inIds.includes(id));
  const keepers = inIds.filter((id) => people.get(id)?.keeper).length;
  const limit = st.maxSize;
  const final = st.kind === "final";
  const notes: string[] = [];
  if (limit !== null && inIds.length > limit) notes.push(`${inIds.length - limit} over the limit of ${limit}`);
  if (final && inIds.length < MIN_FINAL) notes.push(`${MIN_FINAL - inIds.length} more needed for a full side`);
  if (final && inIds.length > MAX_TEAM) notes.push(`${inIds.length - MAX_TEAM} over ${MAX_TEAM}`);
  if (final && keepers < 1) notes.push("needs a goalkeeper");
  if (final && keepers > MAX_KEEPERS) notes.push(`at most ${MAX_KEEPERS} goalkeepers`);

  const set = (id: string, to: "in" | "out") => { setIn((cur) => (to === "in" ? (cur.includes(id) ? cur : [...cur, id]) : cur.filter((x) => x !== id))); setDirty(true); setMsg(null); };
  const onDragEnd = (e: DragEndEvent) => { if (e.over && (e.over.id === "in" || e.over.id === "out")) set(String(e.active.id), e.over.id as "in" | "out"); };
  const save = async () => {
    setBusy(true); setMsg(null);
    const { ok, d } = await call(`/api/admin/squad-pools/${pool.poolId}`, "PATCH", { action: "stage-members", memberIds: inIds });
    setBusy(false);
    if (!ok) { setMsg({ ok: false, text: d.error || "That didn't work." }); return; }
    setMsg({ ok: true, text: "Saved." }); onSaved(d.pool); setDirty(false);
  };
  const keeper = async (id: string, v: boolean) => {
    setBusy(true);
    const { ok, d } = await call(`/api/admin/squad-pools/${pool.poolId}`, "PATCH", { action: "keeper", memberId: id, keeper: v });
    setBusy(false);
    if (ok) onSaved(d.pool); else setMsg({ ok: false, text: d.error || "That didn't work." });
  };
  const card = (id: string, side: "in" | "out") => (
    <Card key={id} id={id} name={people.get(id)?.name ?? id} keeper={!!people.get(id)?.keeper} options={[{ value: side === "in" ? "out" : "in", label: side === "in" ? "Cut" : "Keep" }]} onMove={(to) => set(id, to as "in" | "out")} onKeeper={(v) => void keeper(id, v)} busy={busy} />
  );

  return (
    <div className="space-y-3">
      {msg && <p role="status" className={`rounded-xl p-2 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid gap-3 md:grid-cols-2">
          <Zone id="in" title={`Staying in (${inIds.length}${limit !== null ? ` of ${limit}` : ""})`} hint={final ? `${keepers} goalkeeper${keepers === 1 ? "" : "s"}` : undefined} tone="bg-emerald-50/40">{inIds.map((id) => card(id, "in"))}</Zone>
          <Zone id="out" title={`Cut (${outIds.length})`} tone="bg-red-50/40">{outIds.map((id) => card(id, "out"))}</Zone>
        </div>
      </DndContext>
      {notes.length > 0 && <p className="text-xs font-bold text-amber-700">{notes.join(" · ")}</p>}
      <button className={`${btn} border-2 border-slate-300 text-slate-700`} disabled={busy || !dirty} onClick={() => void save()}>{dirty ? "Save changes" : "Saved"}</button>
    </div>
  );
}
