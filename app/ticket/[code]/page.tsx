"use client";
/* eslint-disable @next/next/no-img-element -- photos and QR codes come from our own API, not a static asset */

// A ticket: the QR code for the door, and buttons to keep it in a phone wallet.

import { useEffect, useState, use } from "react";

interface TicketInfo { eventName: string; eventDate?: string; eventPlace?: string; variantLabel: string; tierLabel: string; holder: string; status: string; orgName?: string; paid: boolean; orderStatus?: string }

export default function TicketPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const [data, setData] = useState<{ ticket: TicketInfo; wallets: { apple: boolean; google: boolean; samsung: boolean } } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { fetch(`/api/public/tickets/${code}`).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) setData(j); else setError("We couldn't find that ticket."); }).catch(() => setError("Couldn't load the ticket.")); }, [code]);
  const t = data?.ticket;
  const when = t?.eventDate ? new Date(t.eventDate).toLocaleString("en-AU", { timeZone: "Australia/Brisbane", dateStyle: "full", timeStyle: "short" }) : "";
  const btn = "block rounded-xl bg-black px-4 py-3 text-center text-sm font-black text-white";
  return (
    <main className="mx-auto max-w-sm space-y-4 px-4 py-8">
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}
      {t && <>
        <div className="rounded-3xl bg-[var(--brand-frame,#06054e)] p-5 text-white">
          {t.orgName && <p className="text-xs font-black uppercase tracking-wide text-indigo-200">{t.orgName}</p>}
          <h1 className="text-2xl font-black">{t.eventName}</h1>
          {when && <p className="mt-1 text-sm font-semibold">{when}</p>}
          {t.eventPlace && <p className="text-sm font-semibold">{t.eventPlace}</p>}
          <div className="mt-4 rounded-2xl bg-white p-3"><img src={`/api/public/tickets/${code}/qr`} alt={`QR code for ${t.holder}'s ticket. Show it at the door.`} className="mx-auto h-auto w-full max-w-[260px]" /></div>
          <p className="mt-3 text-lg font-black">{t.holder}</p>
          <p className="text-sm font-semibold text-indigo-100">{t.variantLabel} ({t.tierLabel})</p>
        </div>
        {t.status === "checked_in" && <p role="status" className="rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700">This ticket has been used.</p>}
        {(t.status === "void" || t.orderStatus === "cancelled" || t.orderStatus === "refunded") && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">This ticket is no longer valid.</p>}
        {!t.paid && t.status === "valid" && t.orderStatus === "awaiting_payment" && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">Not paid yet. You will be asked to pay at the door.</p>}
        {t.status === "valid" && (data.wallets.apple || data.wallets.google || data.wallets.samsung) && <div className="space-y-2">
          {data.wallets.apple && <a className={btn} href={`/api/public/tickets/${code}/wallet/apple`}>Add to Apple Wallet</a>}
          {data.wallets.google && <a className={btn} href={`/api/public/tickets/${code}/wallet/google`}>Add to Google Wallet</a>}
          {data.wallets.samsung && <a className={btn} href={`/api/public/tickets/${code}/wallet/samsung`}>Add to Samsung Wallet</a>}
        </div>}
        <p className="text-center text-xs font-semibold text-slate-500">Keep this page, or take a screenshot of the QR code.</p>
      </>}
    </main>
  );
}
