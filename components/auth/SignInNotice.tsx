"use client";
// Shows, once per sign-in, when this login last signed in, and a warning if this sign-in is from somewhere new.
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";

interface Notice {
  previous: { at: string; device: string; place: string } | null;
  warning: { device: string; place: string; newDevice: boolean; newCountry: boolean } | null;
}

export default function SignInNotice() {
  const { user } = useAuth();
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = user ? `signin-notice:${user.userId}:${user.sessionIssuedAt ?? ""}` : null;

  useEffect(() => {
    if (!key) return;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { /* show anyway */ }
    let alive = true;
    fetch("/api/auth/sign-in-notice", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Notice | null) => { if (alive && d && (d.previous || d.warning)) setNotice(d); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [key]);

  if (!notice) return null;
  const when = notice.previous ? new Date(notice.previous.at).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) : "";
  const where = notice.previous ? [notice.previous.device, notice.previous.place].filter(Boolean).join(", ") : "";
  return (
    <div role="status" className="fixed bottom-4 right-4 z-50 max-w-sm space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-xl">
      {notice.warning && (
        <p className="font-semibold text-amber-800">
          {notice.warning.newCountry ? "Signed in from a new country" : "Signed in from a new device"}: {notice.warning.device}
          {notice.warning.place ? `, ${notice.warning.place}` : ""}. If that wasn&apos;t you, change your password now.
        </p>
      )}
      {notice.previous && <p className="text-slate-600">Last signed in {when}{where ? ` from ${where}` : ""}.</p>}
      <button type="button" onClick={() => setNotice(null)} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 hover:bg-slate-200">Dismiss</button>
    </div>
  );
}
