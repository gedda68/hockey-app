"use client";
// This device: install the app to the home screen, and turn push notifications on or off here.
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const urlBase64ToUint8Array = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const btn = "rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-xs font-black uppercase tracking-wide text-white disabled:opacity-40";

export default function DevicePushCard({ pushLive, onEnabled }: { pushLive: boolean; onEnabled: () => void }) {
  const [installEvt, setInstallEvt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setInstalled(window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    setSupported("serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", h);
    window.addEventListener("appinstalled", () => setInstalled(true));
    if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistration("/").then((r) => r?.pushManager.getSubscription()).then((s) => setOn(!!s)).catch(() => undefined);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  async function enable() {
    setBusy(true); setMsg("");
    try {
      if ((await Notification.requestPermission()) !== "granted") { setMsg("Notifications are blocked for this site. Allow them in your browser settings, then try again."); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const k = await fetch("/api/member/push/vapid-public-key").then((r) => r.json());
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(k.publicKey) }));
      const res = await fetch("/api/member/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) { setMsg("Couldn't save this device."); return; }
      setOn(true); setMsg("Push is on for this device."); onEnabled();
    } catch { setMsg("Couldn't turn push on here."); } finally { setBusy(false); }
  }
  async function disable() {
    setBusy(true); setMsg("");
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await fetch("/api/member/push/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setOn(false); setMsg("Push is off for this device.");
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-widest text-slate-400">This device</p>
      <div>
        <p className="text-sm font-black text-slate-800">App</p>
        {installed ? <p className="text-xs font-semibold text-emerald-700">Installed on this device.</p>
          : installEvt ? <button className={btn} onClick={async () => { await installEvt.prompt(); setInstallEvt(null); }}>Install the app</button>
          : ios ? <p className="text-xs font-semibold text-slate-500">On iPhone or iPad: tap Share, then &quot;Add to Home Screen&quot;. Push notifications work from the installed app.</p>
          : <p className="text-xs font-semibold text-slate-500">Use your browser&apos;s menu to install or add to home screen.</p>}
      </div>
      <div>
        <p className="text-sm font-black text-slate-800">Push notifications</p>
        {!pushLive ? <p className="text-xs font-semibold text-slate-500">Push isn&apos;t switched on for this site yet.</p>
          : !supported ? <p className="text-xs font-semibold text-slate-500">This browser can&apos;t receive push notifications{ios ? " until the app is added to the home screen" : ""}.</p>
          : on ? <button className={btn} disabled={busy} onClick={disable}>Turn off on this device</button>
          : <button className={btn} disabled={busy} onClick={enable}>Turn on for this device</button>}
        {msg && <p role="status" className="mt-1 text-xs font-bold text-slate-700">{msg}</p>}
        <p className="mt-1 text-xs font-semibold text-slate-400">Fees, approvals and membership messages show only &quot;You have a new notification&quot; on your lock screen.</p>
      </div>
    </div>
  );
}
