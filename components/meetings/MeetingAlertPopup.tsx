"use client";

// components/meetings/MeetingAlertPopup.tsx
// The club-wide pop-up for a called AGM or special meeting: when and where, the positions up for election, and
// three actions: nominate, accept the meeting (or send apologies), and add it to a calendar.
// "Remind me later" hides it for this visit; accepting or sending apologies stops it for that meeting.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarPlus, X } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";

interface MeetingAlert {
  meetingId: string; kind: "agm" | "special"; title: string; meetingAt: string; location?: string; onlineLink?: string;
  nominationsOpen: boolean; nominationsCloseAt?: string; popup: boolean; myRsvp: string | null; myNominationsPending: number;
  positions: { positionId: string; title: string; seats: number }[];
  links: { nominate: string; meeting: string; google: string; ics: string };
}

const SNOOZE = "meeting-popup-snoozed";
const snoozed = (): string[] => { try { return JSON.parse(sessionStorage.getItem(SNOOZE) || "[]"); } catch { return []; } };
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const fmtDay = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long" }) : "");

export default function MeetingAlertPopup() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [m, setM] = useState<MeetingAlert | null>(null);
  const [busy, setBusy] = useState(false);

  const find = useCallback(async () => {
    try {
      const d = await fetch("/api/member/meetings", { credentials: "include" }).then((r) => (r.ok ? r.json() : { meetings: [] }));
      const skip = snoozed();
      const next = (d.meetings ?? []).find((x: MeetingAlert) => x.popup && !x.myRsvp && !skip.includes(x.meetingId));
      setM(next ?? null);
    } catch { /* a pop-up is never worth an error */ }
  }, []);

  const uid = user ? String((user as { memberId?: string; id?: string }).memberId ?? (user as { id?: string }).id ?? "me") : "";
  useEffect(() => {
    if (!uid) return;
    const t = setTimeout(find, 3000);
    return () => clearTimeout(t);
  }, [uid, find]);

  if (!m || pathname?.startsWith("/admin/my-meetings")) return null;

  const later = () => { try { sessionStorage.setItem(SNOOZE, JSON.stringify([...snoozed(), m.meetingId])); } catch { /* ignore */ } setM(null); setTimeout(find, 400); };
  const reply = async (response: "attending" | "apologies") => {
    setBusy(true);
    try {
      const r = await fetch(`/api/member/meetings/${encodeURIComponent(m.meetingId)}/rsvp`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ response }) });
      if (r.ok) { setM(null); setTimeout(find, 400); }
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={m.title}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 px-6 pt-6" style={{ borderTop: "6px solid var(--brand-primary, #06054e)" }}>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{m.kind === "agm" ? "Annual General Meeting" : "Special meeting"} · notice to all members</p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">{m.title}</h2>
          </div>
          <button type="button" onClick={later} aria-label="Remind me later" className="rounded-full p-1 text-slate-400 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4 px-6 py-5 text-sm text-slate-700">
          <p><span className="font-semibold">{fmt(m.meetingAt)}</span>{m.location ? <><br />{m.location}</> : null}{m.onlineLink ? <><br /><a className="text-blue-700 underline" href={m.onlineLink} target="_blank" rel="noreferrer">Join online</a></> : null}</p>
          {m.positions.length > 0 && (
            <div>
              <p className="font-semibold text-slate-900">Positions up for election</p>
              <p className="mt-1">{m.positions.map((p) => p.title + (p.seats > 1 ? ` (${p.seats})` : "")).join(" · ")}</p>
            </div>
          )}
          {m.nominationsOpen
            ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Nominations close {fmtDay(m.nominationsCloseAt)}. Each needs a nominee, a nominator, a seconder and the nominee&apos;s consent.</p>
            : <p className="rounded-lg bg-slate-100 px-3 py-2">Nominations have closed. Nominations from the floor are taken at the meeting.</p>}
          {m.myNominationsPending > 0 && <p className="rounded-lg bg-blue-50 px-3 py-2 text-blue-900">You have {m.myNominationsPending} nomination{m.myNominationsPending === 1 ? "" : "s"} waiting for your reply.</p>}
        </div>
        <div className="space-y-3 border-t px-6 py-5">
          <div className="grid gap-2 sm:grid-cols-2">
            <Link href={m.links.nominate} onClick={() => setM(null)} className="rounded-lg px-4 py-2.5 text-center text-sm font-semibold text-white" style={{ background: "var(--brand-primary, #06054e)" }}>{m.nominationsOpen ? "Nominate someone" : "Nominations"}</Link>
            <button type="button" disabled={busy} onClick={() => reply("attending")} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">I&apos;ll attend</button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-1 text-slate-600"><CalendarPlus className="h-4 w-4" />
              <a className="underline" href={m.links.google} target="_blank" rel="noreferrer">Google Calendar</a> ·{" "}
              <a className="underline" href={m.links.ics}>Apple / Outlook (.ics)</a></span>
            <span className="flex gap-3">
              <button type="button" disabled={busy} onClick={() => reply("apologies")} className="text-slate-600 underline">Send apologies</button>
              <button type="button" onClick={later} className="text-slate-600 underline">Remind me later</button>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
