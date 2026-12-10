"use client";
// Shown for a few seconds after an idle sign-out, then the address returns to the plain home page.
import { useEffect, useState } from "react";
import { IDLE_NOTICE_MS, isIdleLanding, withoutIdleMarker } from "@/lib/auth/idleNotice";

export default function IdleNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!isIdleLanding(window.location.search)) return;
    const open = setTimeout(() => setShow(true), 0);
    const t = setTimeout(() => {
      setShow(false);
      window.history.replaceState(window.history.state, "", withoutIdleMarker(window.location.pathname, window.location.search, window.location.hash));
    }, IDLE_NOTICE_MS);
    return () => { clearTimeout(open); clearTimeout(t); };
  }, []);
  if (!show) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 top-4 z-50 mx-auto w-fit max-w-[90vw] rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg">
      You were signed out after a period of inactivity.
    </div>
  );
}
