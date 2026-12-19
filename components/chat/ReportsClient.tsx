"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

type Report = { reportId: string; groupId: string; groupName: string; reason: string; createdAt: string; message: { senderName: string; text: string; sticker: string | null; imageId: string | null } | null };

/** Reported chat messages for the chats you administer (and, for club and association staff, the chats of your clubs). */
export default function ReportsClient() {
  const [rows, setRows] = useState<Report[] | null>(null);
  const load = useCallback(() => {
    fetch("/api/member/chat/reports", { credentials: "include", cache: "no-store" }).then((r) => (r.ok ? r.json() : { reports: [] })).then((j) => setRows(j.reports ?? [])).catch(() => setRows([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (id: string, action: "dismiss" | "remove" | "remove-person") => {
    const res = await fetch(`/api/member/chat/reports/${encodeURIComponent(id)}`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) { toast.error(j?.error || "Couldn't do that."); return; }
    toast.success(action === "dismiss" ? "Report dismissed" : "Done");
    load();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-black text-slate-900">Chat reports</h1>
        <Link href="/admin/chat" className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-700">Back to chat</Link>
      </div>
      {rows === null && <p className="text-sm text-slate-500">Loading…</p>}
      {rows?.length === 0 && <p className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5 text-sm font-bold text-emerald-700">Nothing to review.</p>}
      {rows?.map((r) => (
        <article key={r.reportId} className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-bold text-slate-500">{r.groupName} · reported {new Date(r.createdAt).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" })}</p>
          <div className="mt-2 rounded-xl bg-slate-50 p-3">
            {r.message ? (
              <>
                <p className="text-xs font-black text-slate-600">{r.message.senderName}</p>
                {r.message.imageId && <a href={`/api/member/chat/groups/${encodeURIComponent(r.groupId)}/attachments/${encodeURIComponent(r.message.imageId)}`} target="_blank" rel="noopener noreferrer" className="text-sm font-bold underline">📷 Open the picture</a>}
                {r.message.sticker && <p className="text-4xl">{r.message.sticker}</p>}
                {r.message.text && <p className="whitespace-pre-wrap break-words text-sm text-slate-900">{r.message.text}</p>}
              </>
            ) : <p className="text-sm italic text-slate-500">The message can no longer be shown.</p>}
          </div>
          {r.reason && <p className="mt-2 text-sm text-slate-700">Reason given: {r.reason}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => act(r.reportId, "remove")} className="min-h-11 rounded-xl bg-slate-900 px-3 text-sm font-black text-white">Remove message</button>
            <button type="button" onClick={async () => { if ((await askConfirm("Remove this message and take the sender out of the chat?"))) void act(r.reportId, "remove-person"); }} className="min-h-11 rounded-xl border border-red-200 px-3 text-sm font-black text-red-700">Remove message and person</button>
            <button type="button" onClick={() => act(r.reportId, "dismiss")} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700">Dismiss</button>
          </div>
        </article>
      ))}
      <p className="text-xs text-slate-500">The person who reported a message is not shown. The reported message is kept, encrypted, as a record even after it is removed.</p>
    </div>
  );
}
