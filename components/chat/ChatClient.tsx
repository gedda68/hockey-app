"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { EMOJI_SET, QUICK_REACTIONS, STICKERS, MAX_MESSAGE_CHARS } from "@/lib/chat/stickers";
import { splitLinks } from "@/lib/chat/links";
import type { ChatMessageView } from "@/lib/chat/server";
import { MembersPanel, NewChatPanel } from "@/components/chat/ChatPanels";

type GroupRow = { groupId: string; kind: string; name: string; role: string; muted: boolean; unread: number; canPost: boolean; locked?: boolean; last: { senderName: string; preview: string; createdAt: string } | null };
type Thread = { group: { groupId: string; name: string; role: string; muted: boolean }; canPost: boolean; encrypted: boolean; messages: ChatMessageView[] };

const api = (path: string, init?: RequestInit) => fetch(`/api/member/chat${path}`, { credentials: "include", cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function Text({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((p, i) =>
        p.type === "text" ? <span key={i}>{p.text}</span> : (
          <a key={i} href={p.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="break-all font-bold underline" title={`Opens ${p.host}`}>
            {p.text} <span className="rounded bg-black/10 px-1 text-[10px] no-underline">{p.host}</span>
          </a>
        ),
      )}
    </>
  );
}

/** Team and club chats: a list of chats on the left (or its own screen on a phone) and the conversation on the right. */
export default function ChatClient() {
  const [groups, setGroups] = useState<GroupRow[] | null>(null);
  const [invites, setInvites] = useState<{ groupId: string; name: string }[]>([]);
  const [canStartPrivate, setCanStartPrivate] = useState(false);
  const [panel, setPanel] = useState<"new" | "members" | null>(null);
  const [encrypted, setEncrypted] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [tray, setTray] = useState<"emoji" | "sticker" | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [reply, setReply] = useState<ChatMessageView | null>(null);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadGroups = useCallback(() => {
    api("/groups").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { setGroups(j.groups); setInvites(j.invites ?? []); setCanStartPrivate(Boolean(j.canStartPrivate)); setEncrypted(j.encrypted !== false); } }).catch(() => undefined);
  }, []);
  const loadThread = useCallback((id: string) => {
    api(`/groups/${encodeURIComponent(id)}/messages`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) setThread(j); }).catch(() => undefined);
  }, []);

  useEffect(() => { loadGroups(); const t = setInterval(() => { if (document.visibilityState === "visible") loadGroups(); }, 15000); return () => clearInterval(t); }, [loadGroups]);
  useEffect(() => {
    if (!open) return undefined;
    loadThread(open);
    const t = setInterval(() => { if (document.visibilityState === "visible") loadThread(open); }, 4000);
    return () => clearInterval(t);
  }, [open, loadThread]);
  const count = thread?.messages.length ?? 0;
  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [count, open]);

  const pick = (id: string) => { setPanel(null); setOpen(id); setThread(null); setReply(null); setTray(null); setMenuFor(null); window.dispatchEvent(new Event("chat-read")); };
  const send = async (payload: { text?: string; stickerId?: string }) => {
    if (!open || busy) return;
    setBusy(true);
    const res = await api(`/groups/${encodeURIComponent(open)}/messages`, { method: "POST", body: JSON.stringify({ ...payload, ...(reply ? { replyTo: reply.messageId } : {}) }) }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) { const j = await res?.json().catch(() => ({})); toast.error(j?.error || "Couldn't send that. Try again."); return; }
    setText(""); setReply(null); setTray(null);
    loadThread(open); loadGroups();
  };
  /** Shrinks a photo to at most 1600px on its longest side and re-saves it as JPEG, which also drops its location and camera details. GIFs are sent as they are. */
  const prepare = async (file: File): Promise<Blob> => {
    if (file.type === "image/gif" && file.size <= 3 * 1024 * 1024) return file;
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("no image"))), "image/jpeg", 0.82));
  };
  const sendPicture = async (file: File) => {
    if (!open || busy) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", await prepare(file), "picture.jpg");
      const up = await fetch(`/api/member/chat/groups/${encodeURIComponent(open)}/attachments`, { method: "POST", body: form, credentials: "include" });
      const j = await up.json().catch(() => ({}));
      if (!up.ok) { toast.error(j?.error || "Couldn't add that picture."); return; }
      const res = await api(`/groups/${encodeURIComponent(open)}/messages`, { method: "POST", body: JSON.stringify({ imageId: j.attachmentId, ...(text.trim() ? { text } : {}), ...(reply ? { replyTo: reply.messageId } : {}) }) });
      if (!res.ok) { const e = await res.json().catch(() => ({})); toast.error(e?.error || "Couldn't send that."); return; }
      setText(""); setReply(null); setTray(null);
      loadThread(open); loadGroups();
    } catch {
      toast.error("That file couldn't be read as a picture.");
    } finally { setBusy(false); }
  };
  const act = async (m: ChatMessageView, body: Record<string, unknown>, done?: string) => {
    if (!open) return;
    const res = await api(`/groups/${encodeURIComponent(open)}/messages/${encodeURIComponent(m.messageId)}`, { method: "PATCH", body: JSON.stringify(body) }).catch(() => null);
    if (!res || !res.ok) { const j = await res?.json().catch(() => ({})); toast.error(j?.error || "Couldn't do that."); return; }
    if (done) toast.success(done);
    setMenuFor(null); loadThread(open);
  };
  const respond = async (groupId: string, answer: "accept" | "decline") => {
    await api(`/groups/${encodeURIComponent(groupId)}`, { method: "PATCH", body: JSON.stringify({ respond: answer }) });
    loadGroups(); window.dispatchEvent(new Event("chat-read"));
    if (answer === "accept") pick(groupId);
  };
  const mute = async () => {
    if (!open || !thread) return;
    await api(`/groups/${encodeURIComponent(open)}`, { method: "PATCH", body: JSON.stringify({ muted: !thread.group.muted }) });
    loadThread(open); loadGroups();
  };

  if (groups === null) return <p className="p-4 text-sm text-slate-600">Loading chats…</p>;
  if (groups.length === 0 && invites.length === 0 && !canStartPrivate) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <p className="font-black text-slate-900">No chats yet</p>
        <p className="mt-1 text-sm text-slate-600">You&apos;re added to a team chat when you are on a team&apos;s roster, and to your children&apos;s team chats if you are their parent or guardian.</p>
      </div>
    );
  }

  const byId = new Map((thread?.messages ?? []).map((m) => [m.messageId, m]));
  return (
    <div className="grid min-h-[70vh] gap-3 md:grid-cols-[18rem_1fr]">
      <aside className={`${open ? "hidden md:block" : ""} rounded-2xl border border-slate-200 bg-white p-2`}>
        <div className="flex items-center px-2 pb-2 pt-1">
          <p className="flex-1 text-xs font-black uppercase tracking-widest text-slate-500">Chats</p>
          {canStartPrivate && <button type="button" onClick={() => { setPanel("new"); setOpen(null); }} className="rounded-lg bg-[var(--brand-ink,#06054e)] px-2.5 py-1 text-xs font-black text-white">+ New</button>}
        </div>
        {invites.map((i) => (
          <div key={i.groupId} className="mb-1 rounded-xl border border-yellow-300 bg-yellow-50 p-2">
            <p className="text-sm font-black text-slate-900">Invited to {i.name}</p>
            <div className="mt-1 flex gap-2"><button type="button" onClick={() => respond(i.groupId, "accept")} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-black text-white">Join</button><button type="button" onClick={() => respond(i.groupId, "decline")} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700">Decline</button></div>
          </div>
        ))}
        <ul className="space-y-1">
          {groups.map((g) => (
            <li key={g.groupId}>
              <button type="button" onClick={() => pick(g.groupId)} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50 ${open === g.groupId ? "bg-slate-100" : ""}`}>
                <span aria-hidden className="text-lg">{g.kind === "club" ? "🏢" : g.kind === "committee" ? "📋" : g.kind === "association" ? "🏛️" : g.kind === "direct" ? "👤" : g.kind === "group" ? "👥" : "🏑"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black text-slate-900">{g.name}</span>
                  <span className="block truncate text-xs text-slate-500">{g.locked ? "Waiting for a parent or guardian to join" : g.last ? `${g.last.senderName ? `${g.last.senderName}: ` : ""}${g.last.preview}` : "No messages yet"}</span>
                </span>
                {g.unread > 0 && <span aria-label={`${g.unread} unread`} className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-black text-white">{g.unread > 99 ? "99+" : g.unread}</span>}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className={`${open || panel ? "" : "hidden md:flex"} flex min-h-[70vh] flex-col rounded-2xl border border-slate-200 bg-white`}>
        {panel === "new" ? (
          <div className="p-3"><NewChatPanel onClose={() => setPanel(null)} onDone={(id) => { loadGroups(); pick(id); }} /></div>
        ) : !open || !thread ? (
          <p className="m-auto max-w-sm p-6 text-center text-sm text-slate-500">{open && groups.find((g) => g.groupId === open)?.locked ? "Players under 16 can only be in a chat while a parent or guardian is in it too. This chat opens once one of them joins." : open ? "Loading…" : "Pick a chat"}</p>
        ) : (
          <>
            <header className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
              <button type="button" onClick={() => setOpen(null)} className="rounded-lg px-2 py-1 text-sm font-bold text-slate-600 md:hidden" aria-label="Back to chats">←</button>
              <h2 className="min-w-0 flex-1 truncate font-black text-slate-900">{thread.group.name}</h2>
              <span title="Messages are stored encrypted" className="text-xs font-bold text-emerald-700">🔒 Encrypted</span>
              <button type="button" onClick={() => setPanel(panel === "members" ? null : "members")} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-700">People</button>
              <button type="button" onClick={mute} className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-700">{thread.group.muted ? "Unmute" : "Mute"}</button>
            </header>

            {panel === "members" && <div className="border-b border-slate-100 p-3"><MembersPanel groupId={open} name={thread.group.name} onClose={() => setPanel(null)} onLeft={() => { setPanel(null); setOpen(null); setThread(null); loadGroups(); }} /></div>}
            <ul className="flex-1 space-y-2 overflow-y-auto p-3" aria-live="polite">
              {thread.messages.length === 0 && <li className="p-6 text-center text-sm text-slate-500">No messages yet. Say g&apos;day.</li>}
              {thread.messages.map((m) => (
                <li key={m.messageId} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${m.deleted ? "bg-slate-50 italic text-slate-400" : m.mine ? "bg-[var(--brand-ink,#06054e)] text-white" : "bg-slate-100 text-slate-900"}`}>
                    {m.deleted ? <p className="text-sm">Message removed</p> : (
                      <>
                        {!m.mine && <p className="text-xs font-black opacity-70">{m.senderName}</p>}
                        {m.replyTo && byId.get(m.replyTo) && <p className="mb-1 truncate rounded bg-black/10 px-2 py-0.5 text-xs opacity-80">↩ {byId.get(m.replyTo)!.sticker?.glyph ?? (byId.get(m.replyTo)!.text || "📷 Picture")}</p>}
                        {m.imageId && (
                          <a href={`/api/member/chat/groups/${encodeURIComponent(open ?? "")}/attachments/${encodeURIComponent(m.imageId)}`} target="_blank" rel="noopener noreferrer" className="mb-1 block">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/api/member/chat/groups/${encodeURIComponent(open ?? "")}/attachments/${encodeURIComponent(m.imageId)}`} alt="Picture sent in chat" loading="lazy" className="max-h-72 max-w-full rounded-xl object-contain" />
                          </a>
                        )}
                        {m.sticker ? <p className="text-5xl leading-tight" role="img" aria-label={m.sticker.label}>{m.sticker.glyph}</p> : m.text ? <p className="whitespace-pre-wrap break-words text-sm"><Text text={m.text} /></p> : null}
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {m.reactions.map((r) => (
                            <button key={r.emoji} type="button" onClick={() => act(m, { action: "react", emoji: r.emoji })} className={`rounded-full border px-1.5 text-xs ${r.mine ? "border-yellow-400 bg-yellow-100 text-slate-900" : "border-black/10 bg-white/70 text-slate-800"}`}>{r.emoji} {r.count}</button>
                          ))}
                          <span className="ml-auto text-[10px] opacity-60">{time(m.createdAt)}</span>
                          <button type="button" aria-label="Message options" onClick={() => setMenuFor(menuFor === m.messageId ? null : m.messageId)} className="px-1 text-xs opacity-60 hover:opacity-100">⋯</button>
                        </div>
                        {menuFor === m.messageId && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 rounded-xl bg-white p-1.5 text-slate-800 shadow">
                            {QUICK_REACTIONS.map((e) => <button key={e} type="button" onClick={() => act(m, { action: "react", emoji: e })} className="rounded px-1 text-lg hover:bg-slate-100">{e}</button>)}
                            <button type="button" onClick={() => { setReply(m); setMenuFor(null); }} className="rounded px-2 text-xs font-bold hover:bg-slate-100">Reply</button>
                            {(m.mine || thread.group.role === "moderator") && <button type="button" onClick={() => act(m, { action: "delete" })} className="rounded px-2 text-xs font-bold text-red-700 hover:bg-red-50">Remove</button>}
                            {!m.mine && <button type="button" onClick={() => act(m, { action: "report", reason: "" }, "Reported. A coach or administrator will look at it.")} className="rounded px-2 text-xs font-bold hover:bg-slate-100">Report</button>}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
              <div ref={bottom} />
            </ul>

            {thread.canPost ? (
              <footer className="border-t border-slate-100 p-2">
                {reply && <p className="mb-1 flex items-center justify-between rounded bg-slate-100 px-2 py-1 text-xs text-slate-600"><span className="truncate">Replying to {reply.senderName}: {reply.sticker?.glyph ?? reply.text}</span><button type="button" onClick={() => setReply(null)} aria-label="Cancel reply">✕</button></p>}
                {tray === "emoji" && <div className="mb-2 grid max-h-40 grid-cols-8 gap-1 overflow-y-auto rounded-xl bg-slate-50 p-2 sm:grid-cols-12">{EMOJI_SET.map((e) => <button key={e} type="button" onClick={() => setText((t) => t + e)} className="rounded text-xl hover:bg-slate-200">{e}</button>)}</div>}
                {tray === "sticker" && <div className="mb-2 grid max-h-40 grid-cols-4 gap-2 overflow-y-auto rounded-xl bg-slate-50 p-2 sm:grid-cols-6">{STICKERS.map((s) => <button key={s.id} type="button" onClick={() => send({ stickerId: s.id })} title={s.label} className="rounded-xl p-1 text-3xl hover:bg-slate-200">{s.glyph}</button>)}</div>}
                <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ text }); }} className="flex items-end gap-2">
                  <button type="button" onClick={() => setTray(tray === "emoji" ? null : "emoji")} aria-label="Emoji" className="min-h-11 rounded-xl px-2 text-xl hover:bg-slate-100">😀</button>
                  <button type="button" onClick={() => fileInput.current?.click()} aria-label="Add a picture" disabled={busy} className="min-h-11 rounded-xl px-2 text-xl hover:bg-slate-100">📷</button>
                  <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void sendPicture(f); }} />
                  <button type="button" onClick={() => setTray(tray === "sticker" ? null : "sticker")} aria-label="Stickers" className="min-h-11 rounded-xl px-2 text-xl hover:bg-slate-100">🏑</button>
                  <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, MAX_MESSAGE_CHARS))} rows={1} placeholder="Message" aria-label="Message"
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (text.trim()) send({ text }); } }}
                    className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  <button type="submit" disabled={busy || !text.trim()} className="min-h-11 rounded-xl bg-[var(--brand-ink,#06054e)] px-4 text-sm font-black text-white disabled:opacity-40">Send</button>
                </form>
              </footer>
            ) : (
              <p className="border-t border-slate-100 p-3 text-center text-xs text-slate-500">{encrypted ? "You can read this chat but not post in it. Young players can post once a coach or manager is on the team." : "Chat isn't switched on yet."}</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
