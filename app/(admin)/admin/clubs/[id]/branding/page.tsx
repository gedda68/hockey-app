"use client";

// A club's look: colours (with a live preview), logo and the two optional header banners. Saved on their own, so the
// rest of the club's details are never touched.

import { use, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import ThemePreview from "@/components/admin/ThemePreview";

interface Club { id: string; name: string; logo?: string; colors?: { primary?: string; secondary?: string; accent?: string }; branding?: Record<string, unknown> }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";
const HEX = /^#[0-9a-fA-F]{6}$/;

function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className={labelCls} htmlFor={`c-${label}`}>{label}</label>
      <div className="flex items-center gap-3">
        <input aria-label={`${label} picker`} type="color" value={HEX.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="h-12 w-14 cursor-pointer rounded-xl border-2 border-slate-200" />
        <input id={`c-${label}`} className={`${inputCls} font-mono`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="#000000" />
      </div>
    </div>
  );
}

export default function ClubBrandingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [club, setClub] = useState<Club | null>(null);
  const [error, setError] = useState("");
  const [f, setF] = useState({ primary: "#06054e", secondary: "#FFD700", accent: "#ffffff", logo: "", adminBanner: "", publicBanner: "" });
  const [busy, setBusy] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch(`/api/admin/clubs/${encodeURIComponent(id)}`, { credentials: "include" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.club) throw new Error(d.error || "Couldn't load the club");
        const c = d.club as Club;
        setClub(c);
        setF({
          primary: c.colors?.primary || "#06054e", secondary: c.colors?.secondary || "#FFD700", accent: c.colors?.accent || "#ffffff",
          logo: c.logo || "", adminBanner: String(c.branding?.adminHeaderBannerUrl ?? ""), publicBanner: String(c.branding?.publicHeaderBannerUrl ?? ""),
        });
      } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load the club"); }
    })();
  }, [id]);

  const upload = async (file: File, field: "logo" | "adminBanner" | "publicBanner") => {
    if (!club) return;
    setBusy(field);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", `clubs/${encodeURIComponent(club.id)}/branding`);
      const r = await fetch("/api/admin/upload/image", { method: "POST", body: fd, credentials: "include" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || typeof d.url !== "string") throw new Error(d.error || "Upload failed");
      setF((p) => ({ ...p, [field]: d.url }));
      toast.success("Uploaded. Save to keep it.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); } finally { setBusy(""); }
  };

  const valid = HEX.test(f.primary) && HEX.test(f.secondary) && HEX.test(f.accent);
  const save = async () => {
    if (!club) return;
    setBusy("save");
    try {
      const body = {
        colors: { primary: f.primary, secondary: f.secondary, accent: f.accent },
        logo: f.logo.trim() || null,
        branding: { ...(club.branding ?? {}), adminHeaderBannerUrl: f.adminBanner.trim() || null, publicHeaderBannerUrl: f.publicBanner.trim() || null },
      };
      const r = await fetch(`/api/admin/clubs/${encodeURIComponent(id)}`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't save");
      toast.success("Branding saved. Reload to see it across the site.");
      setClub({ ...club, logo: body.logo ?? undefined, colors: body.colors, branding: body.branding });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); } finally { setBusy(""); }
  };

  const imageField = (label: string, field: "logo" | "adminBanner" | "publicBanner", hint: string) => (
    <div className="space-y-2">
      <label className={labelCls} htmlFor={`i-${field}`}>{label}</label>
      <p className="text-xs font-semibold text-slate-500">{hint}</p>
      <div className="flex flex-wrap gap-2">
        <input id={`i-${field}`} className={`${inputCls} flex-1`} value={f[field]} onChange={(e) => setF({ ...f, [field]: e.target.value })} placeholder="https://… or leave empty" />
        <label className="inline-flex cursor-pointer items-center rounded-xl bg-slate-700 px-4 py-2 text-xs font-black uppercase text-white">
          {busy === field ? "Uploading…" : "Upload"}
          <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" disabled={busy === field} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void upload(file, field); }} />
        </label>
        {f[field] && <button type="button" onClick={() => setF({ ...f, [field]: "" })} className="rounded-xl border-2 border-slate-200 px-3 text-xs font-black text-red-700">Clear</button>}
      </div>
      {f[field] ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={f[field]} alt={`${label} preview`} className={field === "logo" ? "h-16 w-auto rounded-lg border border-slate-200" : "max-h-20 w-full max-w-2xl rounded-lg border border-slate-200 object-cover"} />
      ) : null}
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
      <PageHeader eyebrow="Club" title="Branding" subtitle="Your club's colours, logo and header images. They show on your club's site and in the admin area." />
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {!club && !error ? <div className="flex justify-center py-12"><Loader2 className="animate-spin text-slate-400" /></div> : club && (
        <>
          <section aria-label="Colours" className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5">
            <h2 className="font-black text-slate-800">Colours</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <ColourField label="Primary" value={f.primary} onChange={(v) => setF({ ...f, primary: v })} />
              <ColourField label="Secondary" value={f.secondary} onChange={(v) => setF({ ...f, secondary: v })} />
              <ColourField label="Accent" value={f.accent} onChange={(v) => setF({ ...f, accent: v })} />
            </div>
            {!valid && <p role="alert" className="text-sm font-bold text-red-700">Colours need six digits, like #06054e.</p>}
            <ThemePreview colours={{ primaryColor: f.primary, secondaryColor: f.secondary, accentColor: f.accent }} name={club.name} />
          </section>
          <section aria-label="Images" className="space-y-5 rounded-2xl border-2 border-slate-100 bg-white p-5">
            <h2 className="font-black text-slate-800">Logo and header images</h2>
            {imageField("Logo", "logo", "Shown beside your club's name.")}
            {imageField("Admin header image (optional)", "adminBanner", "A wide image behind the admin header. Leave empty to use your colours.")}
            {imageField("Public site header image (optional)", "publicBanner", "A wide image behind the public site's top bar. Leave empty to use your colours.")}
          </section>
          <button type="button" disabled={!valid || busy === "save"} onClick={save} className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white disabled:opacity-50">{busy === "save" && <Loader2 className="animate-spin" size={16} />} Save branding</button>
        </>
      )}
    </div>
  );
}
