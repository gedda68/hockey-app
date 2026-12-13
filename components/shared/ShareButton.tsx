"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { toast } from "sonner";
import { shareLink } from "@/lib/share";

/**
 * One Share button for scores, events, news and competitions. "glass" is the soft translucent pill for coloured or dark
 * headers; "solid" is for white cards. Uses the phone's share sheet when there is one, otherwise copies the link.
 */
export default function ShareButton({ title, text, url, label = "Share", tone = "glass", className = "" }: {
  title: string; text?: string; url?: string; label?: string; tone?: "glass" | "solid"; className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const look = tone === "glass"
    ? "bg-white/20 text-white hover:bg-white/30 backdrop-blur-sm"
    : "bg-slate-100 text-slate-700 hover:bg-slate-200";
  async function go() {
    const r = await shareLink({ title, text, url });
    if (r === "copied") { setCopied(true); toast.success("Link copied"); window.setTimeout(() => setCopied(false), 2000); }
    else if (r === "failed") toast.error("Couldn't share. Copy the address from your browser instead.");
  }
  return (
    <button type="button" onClick={go} aria-label={`${label}: ${title}`} className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-black transition-colors ${look} ${className}`}>
      {copied ? <Check size={16} aria-hidden /> : <Share2 size={16} aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}
