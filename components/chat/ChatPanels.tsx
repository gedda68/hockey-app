"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

const api = (path: string, init?: RequestInit) => fetch(`/api/member/chat${path}`, { credentials: "include", cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
type Contact = { memberId: string; name: string; child?: boolean };
type Person = { memberId: string; name: string; role: string; invited: boolean; mine: boolean };

function useContacts() {
  const [q, setQ] = useState("");
  const [list, setList] = useState<Contact[] | null>(null);
  useEffect(() => {
    const t = setTimeout(() => { api(`/contacts?q=${encodeURIComponent(q)}`).then((r) => (r.ok ? r.json() : null)).then((j) => setList(j?.contacts ?? [])).catch(() => setList([])); }, 200);
    return () => clearTimeout(t);
  }, [q]);
  return { q, setQ, list };
}

const box = "rounded-2xl border border-slate-200 bg-white p-3";
const btn = "min-h-11 rounded-xl px-3 text-sm font-black";

/** Start a private chat with one person, or a group (like Messenger) and invite people. People must be 16 or over and already share a chat with you. */
export function NewChatPanel({ onDone, onClose }: { onDone: (groupId: string) => void; onClose: () => void }) {
  const [mode, setMode] = useState<"direct" | "group">("direct");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const { q, setQ, list } = useContacts();

  const go = async (body: unknown) => {
    setBusy(true);
    const res = await api("/groups", { method: "POST", body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) { toast.error(j?.error || "Couldn't start that chat."); return; }
    if (body && (body as { kind: string }).kind === "group") toast.success(j.invited ? `Group created. ${j.invited} invited.` : "Group created.");
    onDone(j.groupId);
  };
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className={box}>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 font-black text-slate-900">New chat</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="px-2 text-slate-500">✕</button>
      </div>
      <div className="mt-2 flex gap-1" role="tablist">
        {(["direct", "group"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`${btn} ${mode === m ? "bg-[var(--brand-ink,#06054e)] text-white" : "bg-slate-100 text-slate-700"}`}>{m === "direct" ? "Message someone" : "New group"}</button>
        ))}
      </div>
      {mode === "group" && <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Group name" aria-label="Group name" className="mt-3 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" />}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people you share a chat with" aria-label="Search people" className="mt-2 min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" />
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
        {list === null && <li className="p-2 text-sm text-slate-500">Loading…</li>}
        {list?.length === 0 && <li className="p-2 text-sm text-slate-500">Nobody to show. You can message people who are in a chat with you.</li>}
        {list?.map((c) => (
          <li key={c.memberId}>
            {mode === "direct" ? (
              <button type="button" disabled={busy} onClick={() => go({ kind: "direct", memberId: c.memberId })} className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm font-bold hover:bg-slate-50">{c.name}{c.child && <span className="ml-2 text-xs font-normal text-slate-500">under 16: a parent or guardian is invited too</span>}</button>
            ) : (
              <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 text-sm font-bold hover:bg-slate-50"><input type="checkbox" checked={picked.includes(c.memberId)} onChange={() => toggle(c.memberId)} />{c.name}{c.child && <span className="text-xs font-normal text-slate-500">under 16: a parent or guardian is invited too</span>}</label>
            )}
          </li>
        ))}
      </ul>
      {mode === "group" && (
        <button type="button" disabled={busy || !name.trim()} onClick={() => go({ kind: "group", name, memberIds: picked })} className={`${btn} mt-3 w-full bg-[var(--brand-ink,#06054e)] text-white disabled:opacity-40`}>Create group{picked.length ? ` and invite ${picked.length}` : ""}</button>
      )}
      <p className="mt-2 text-xs text-slate-500">You&apos;ll be the administrator. People you invite join when they accept.</p>
    </div>
  );
}

/** Members of a chat: administrators can add, remove and nominate other administrators. Everyone can leave. */
export function MembersPanel({ groupId, name, onClose, onLeft }: { groupId: string; name: string; onClose: () => void; onLeft: () => void }) {
  const [data, setData] = useState<{ members: Person[]; kind: string; iAmAdmin: boolean; adminCount: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(name);
  const { q, setQ, list } = useContacts();
  const base = `/groups/${encodeURIComponent(groupId)}`;
  const load = useCallback(() => { api(`${base}/members`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) setData(j); }).catch(() => undefined); }, [base]);
  useEffect(() => { load(); }, [load]);

  const call = async (path: string, method: string, body?: unknown, done?: string) => {
    const res = await api(path, { method, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) { toast.error(j?.error || "Couldn't do that."); return false; }
    if (done) toast.success(done);
    return true;
  };
  if (!data) return <div className={box}><p className="text-sm text-slate-500">Loading…</p></div>;
  const here = new Set(data.members.map((m) => m.memberId));
  const canManage = data.iAmAdmin && data.kind !== "direct";
  const canRename = canManage && data.kind !== "club";

  return (
    <div className={box}>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 font-black text-slate-900">People in this chat</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="px-2 text-slate-500">✕</button>
      </div>
      {canRename && (
        <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (title.trim() && await call(base, "PATCH", { name: title }, "Renamed")) load(); }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} aria-label="Chat name" className="min-h-11 flex-1 rounded-xl border border-slate-200 px-3 text-sm" />
          <button type="submit" className={`${btn} bg-slate-100 text-slate-800`}>Rename</button>
        </form>
      )}
      <ul className="mt-2 divide-y divide-slate-100">
        {data.members.map((m) => (
          <li key={m.memberId} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">{m.name}{m.invited && <span className="ml-2 rounded bg-slate-100 px-1.5 text-[10px] font-black text-slate-600">INVITED</span>}{m.role === "moderator" && !m.invited && <span className="ml-2 rounded bg-yellow-100 px-1.5 text-[10px] font-black text-yellow-900">ADMIN</span>}</span>
            {canManage && !m.invited && (
              <button type="button" className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold" onClick={async () => { if (await call(`${base}/members/${encodeURIComponent(m.memberId)}`, "PATCH", { role: m.role === "moderator" ? "member" : "moderator" })) load(); }}>{m.role === "moderator" ? "Remove admin" : "Make admin"}</button>
            )}
            {canManage && !m.mine && (
              <button type="button" className="rounded-lg border border-red-200 px-2 py-1 text-xs font-bold text-red-700" onClick={async () => { if ((await askConfirm(`Remove ${m.name} from this chat?`)) && await call(`${base}/members/${encodeURIComponent(m.memberId)}`, "DELETE", undefined, "Removed")) load(); }}>Remove</button>
            )}
          </li>
        ))}
      </ul>
      {data.adminCount < 1 && data.kind !== "direct" && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">This chat has no administrator yet. Ask a coach or manager to join, or ask an administrator to nominate someone.</p>}
      {canManage && (
        <div className="mt-3">
          <button type="button" onClick={() => setAdding(!adding)} className={`${btn} bg-slate-100 text-slate-800`}>{adding ? "Done adding" : "Add people"}</button>
          {adding && (
            <div className="mt-2">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people you share a chat with" aria-label="Search people" className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              <ul className="mt-1 max-h-48 overflow-y-auto">
                {(list ?? []).filter((c) => !here.has(c.memberId)).map((c) => (
                  <li key={c.memberId}><button type="button" className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-bold hover:bg-slate-50" onClick={async () => { if (await call(`${base}/members`, "POST", { memberIds: [c.memberId] }, `Invited ${c.name}`)) load(); }}>{c.name}<span className="text-xs text-slate-500">Invite</span></button></li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-slate-500">People join when they accept. Players under 16 are only in a chat while a parent or guardian is in it too, so a parent or guardian is invited with them.</p>
            </div>
          )}
        </div>
      )}
      <button type="button" className={`${btn} mt-3 w-full border border-red-200 text-red-700`} onClick={async () => { const me = data.members.find((m) => m.mine); if (me && (await askConfirm("Leave this chat?")) && await call(`${base}/members/${encodeURIComponent(me.memberId)}`, "DELETE", undefined, "You left the chat")) onLeft(); }}>Leave chat</button>
    </div>
  );
}
