"use client";

/**
 * /clubs/[clubId]/register            (open: the club's Join page)
 * /clubs/[clubId]/register?token=<hex> (invite link)
 *
 * The same detailed new-member workflow as Admin > Add Member, for the public: Personal, Contact, Emergency, Address,
 * Membership (with the fee), Medical and Review. Every drop-down is a type-ahead fed by the club's own lists
 * (Admin > Categories), so each club offers its own options.
 */

import { useEffect, useState, useCallback, useMemo } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { User, Mail, Phone, MapPin, Shield, Heart, ClipboardCheck, CheckCircle, AlertTriangle, ChevronRight, ChevronLeft, Loader2, Camera } from "lucide-react";
import TypeaheadSelect from "@/components/ui/TypeaheadSelect";
import type { TokenValidationResponse } from "@/types/inviteTokens";
import type { ClubLists } from "@/components/registration/ClubListsContext";

const EMPTY_LISTS: ClubLists = { salutation: [], gender: [], relationship: [], state: [], membershipType: [], membershipRole: [], membershipStatus: [], insurer: [] };
const STEPS = [
  { label: "Personal", icon: User }, { label: "Contact", icon: Mail }, { label: "Emergency", icon: Phone }, { label: "Address", icon: MapPin },
  { label: "Membership", icon: Shield }, { label: "Medical", icon: Heart }, { label: "Review", icon: ClipboardCheck },
];

interface Form {
  salutation: string; firstName: string; lastName: string; dateOfBirth: string; gender: string;
  email: string; mobile: string; phone: string;
  ecName: string; ecRelationship: string; ecPhone: string; ecEmail: string;
  street: string; suburb: string; state: string; postcode: string; country: string;
  membershipType: string; membershipRoles: string[]; photoUrl: string;
  conditions: string; medications: string; allergies: string; doctorName: string; doctorPhone: string; insurer: string; insurerNumber: string;
  consent: boolean;
}
const BLANK: Form = {
  salutation: "", firstName: "", lastName: "", dateOfBirth: "", gender: "", email: "", mobile: "", phone: "",
  ecName: "", ecRelationship: "", ecPhone: "", ecEmail: "", street: "", suburb: "", state: "", postcode: "", country: "Australia",
  membershipType: "", membershipRoles: [], photoUrl: "", conditions: "", medications: "", allergies: "", doctorName: "", doctorPhone: "", insurer: "", insurerNumber: "", consent: false,
};

interface FeeLineQ { itemId: string; name: string; amount: number; gstIncluded: boolean; type: "club" | "association"; selectable: boolean }
interface FeeQuote { category: string; categoryLabel: string; lines: FeeLineQ[]; totalDollars: number }
const AVATARS = Array.from({ length: 8 }, (_, i) => `/avatars/avatar-${i + 1}.svg`);

/** Shrinks a big photo in the browser before it is sent (long side 900px, JPEG). Falls back to the original. */
async function shrinkPhoto(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.85));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

interface RegistrationResult { memberId: string; requestId: string | null; status: string; requiresFee: boolean; feeAmountCents?: number; feeDescription?: string; clubName: string; seasonYear: string }

const INPUT = "w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500";
const opts = (items: { id: string; name: string }[]) => items.map((i) => ({ value: i.id, label: i.name }));

function Field({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-1">{label}{required && <span className="text-red-500 ml-0.5">*</span>}</label>
      {children}
      {error && <p role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export default function ClubRegisterPage() {
  const { clubId } = useParams<{ clubId: string }>();
  const token = useSearchParams().get("token") ?? "";

  const [validating, setValidating] = useState(true);
  const [tokenData, setTokenData] = useState<TokenValidationResponse | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [lists, setLists] = useState<ClubLists>(EMPTY_LISTS);
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(BLANK);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<RegistrationResult | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [quote, setQuote] = useState<FeeQuote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [keptFees, setKeptFees] = useState<Record<string, boolean>>({});
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  // With an invite link the link decides the roles and season; without one the club's open sign-up options are used.
  const load = useCallback(async () => {
    try {
      const [res, listRes] = await Promise.all([
        fetch(token ? `/api/clubs/${clubId}/invites/${token}` : `/api/clubs/${clubId}/registration-options`),
        fetch(`/api/clubs/${clubId}/registration-lists`).catch(() => null),
      ]);
      const data = await res.json();
      if (data.valid) setTokenData(data as TokenValidationResponse);
      else setTokenError(data.reason ?? (token ? "Invalid or expired invite link." : "Online sign-up isn't available for this club right now."));
      if (listRes?.ok) setLists({ ...EMPTY_LISTS, ...(await listRes.json()).lists });
    } catch {
      setTokenError("Could not load the sign-up form. Please check your connection and try again.");
    } finally {
      setValidating(false);
    }
  }, [clubId, token]);
  useEffect(() => { void load(); }, [load]);

  const label = useCallback((key: keyof ClubLists, id: string) => lists[key].find((o) => o.id === id)?.name ?? id, [lists]);
  const roleKey = f.membershipRoles.join(",");
  const seasonForFees = tokenData?.seasonYear;
  // The fees come from the fee schedule for what the member will do and their age.
  useEffect(() => {
    if (step !== 4 || !f.dateOfBirth) return;
    let live = true;
    fetch(`/api/clubs/${clubId}/registration-fees`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ membershipRoleIds: roleKey ? roleKey.split(",") : [], dateOfBirth: f.dateOfBirth, seasonYear: seasonForFees }) })
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
      .then(({ ok, j }) => { if (!live) return; if (!ok) { setQuoteError(j.error ?? "Couldn't work out the fees."); setQuote(null); return; } setQuoteError(""); setQuote(j as FeeQuote); setKeptFees((k) => { const n: Record<string, boolean> = {}; for (const l of (j as FeeQuote).lines) n[l.itemId] = l.selectable ? k[l.itemId] ?? true : true; return n; }); })
      .catch(() => { if (live) setQuoteError("Couldn't work out the fees."); });
    return () => { live = false; };
  }, [step, clubId, roleKey, f.dateOfBirth, seasonForFees]);
  const payLines = (quote?.lines ?? []).filter((l) => keptFees[l.itemId] !== false);
  const payTotal = payLines.reduce((s, l) => s + l.amount, 0);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError("");
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setPhotoError("Please choose a JPEG, PNG or WebP photo."); return; }
    setPhotoBusy(true);
    try {
      const small = await shrinkPhoto(file);
      const fd = new FormData(); fd.append("file", small);
      const r = await fetch(`/api/clubs/${clubId}/registration-photo`, { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't upload the photo");
      set("photoUrl", j.url); setPhotoPreview(URL.createObjectURL(small));
    } catch (e) { setPhotoError(e instanceof Error ? e.message : "Couldn't upload the photo"); } finally { setPhotoBusy(false); }
  }
  const typeOptions = useMemo(() => opts(lists.membershipType), [lists.membershipType]);

  function validate(s: number): Record<string, string> {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!f.firstName.trim()) e.firstName = "First name is required";
      if (!f.lastName.trim()) e.lastName = "Last name is required";
      if (!f.dateOfBirth) e.dateOfBirth = "Date of birth is required";
      if (!f.gender) e.gender = "Please select a gender";
    }
    if (s === 1) {
      if (!f.email.trim()) e.email = "Email address is required";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) e.email = "Please enter a valid email address";
    }
    if (s === 2) {
      if (!f.ecName.trim()) e.ecName = "Emergency contact name is required";
      if (!f.ecRelationship) e.ecRelationship = "Relationship is required";
      if (!f.ecPhone.trim()) e.ecPhone = "Emergency contact phone is required";
    }
    if (s === 3) {
      if (!f.street.trim()) e.street = "Street address is required";
      if (!f.suburb.trim()) e.suburb = "Suburb is required";
      if (!f.state) e.state = "State is required";
      if (!/^\d{4}$/.test(f.postcode)) e.postcode = "Postcode must be 4 digits";
    }
    if (s === 4) {
      if (typeOptions.length > 0 && !f.membershipType) e.membershipType = "Please choose a membership type";
      if (lists.membershipRole.length > 0 && f.membershipRoles.length === 0) e.membershipRoles = "Please choose what you will do at the club";
      if (!quote) e.fees = quoteError || "Waiting for your fees…";
    }
    if (s === 6 && !f.consent) e.consent = "Please confirm the declaration to register";
    return e;
  }
  const go = (to: number) => { setStep(to); window.scrollTo({ top: 0, behavior: "smooth" }); };
  function next() { const e = validate(step); setErrors(e); if (Object.keys(e).length === 0) go(step + 1); }
  function back() { setErrors({}); go(step - 1); }

  async function submit() {
    const e = validate(6); setErrors(e);
    if (Object.keys(e).length > 0 || !tokenData) return;
    setSubmitting(true); setSubmitError(null);
    try {
      const body = {
        ...(token ? { token } : {}),
        personalInfo: { salutation: f.salutation || undefined, firstName: f.firstName.trim(), lastName: f.lastName.trim(), dateOfBirth: f.dateOfBirth, gender: f.gender },
        contact: {
          email: f.email.trim().toLowerCase(), phone: f.phone.trim() || undefined, mobile: f.mobile.trim() || undefined,
          emergencyContact: { name: f.ecName.trim(), relationship: f.ecRelationship, phone: f.ecPhone.trim(), email: f.ecEmail.trim() || undefined },
        },
        address: { street: f.street.trim(), suburb: f.suburb.trim(), state: f.state, postcode: f.postcode, country: f.country.trim() || "Australia" },
        membership: { membershipTypeId: f.membershipType || undefined, membershipRoleIds: f.membershipRoles },
        chosenFeeIds: (quote?.lines ?? []).filter((l) => l.selectable && keptFees[l.itemId] !== false).map((l) => l.itemId),
        photoUrl: f.photoUrl || undefined,
        medical: { conditions: f.conditions, medications: f.medications, allergies: f.allergies, doctorName: f.doctorName, doctorPhone: f.doctorPhone, privateHealth: { provider: f.insurer ? label("insurer", f.insurer) : "", memberNumber: f.insurerNumber } },
        consent: true,
      };
      const res = await fetch(`/api/clubs/${clubId}/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) { setSubmitError(data.error ?? "Registration failed. Please try again."); return; }
      setResult(data as RegistrationResult);
    } catch {
      setSubmitError("Network error — please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const shell = "min-h-[60vh] rounded-3xl bg-slate-50 flex items-center justify-center p-4";
  if (result) {
    return (
      <div className={shell}>
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 bg-teal-100 rounded-full flex items-center justify-center mx-auto mb-4"><CheckCircle className="w-9 h-9 text-teal-600" /></div>
          <h1 className="text-2xl font-black text-slate-800 mb-1">Registration complete!</h1>
          <p className="text-slate-500 text-sm mb-6">Welcome to <strong>{result.clubName}</strong> — {result.seasonYear} season.</p>
          <div className="bg-slate-50 rounded-xl p-4 mb-6 text-left space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Member ID</span><span className="font-mono font-bold text-slate-800">{result.memberId}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Status</span><span className={`font-semibold ${result.status === "pending_payment" ? "text-amber-600" : result.status === "awaiting_approval" ? "text-blue-600" : "text-teal-600"}`}>{result.status === "pending_payment" ? "Payment required" : result.status === "awaiting_approval" ? "Awaiting approval" : "Submitted"}</span></div>
            {result.requiresFee && result.feeAmountCents !== undefined && <div className="flex justify-between"><span className="text-slate-500">Fee</span><span className="font-semibold text-slate-800">${(result.feeAmountCents / 100).toFixed(2)} AUD</span></div>}
          </div>
          {result.status === "pending_payment" && <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-left text-sm text-amber-800"><strong>Payment required:</strong> your club will contact you with payment details.{result.feeDescription && <p className="mt-1 text-xs text-amber-700">{result.feeDescription}</p>}</div>}
          <p className="text-xs text-slate-400">A confirmation email has been sent to your inbox. Keep your Member ID safe.</p>
        </div>
      </div>
    );
  }
  if (validating) return <div className={shell}><Loader2 className="w-8 h-8 text-teal-600 animate-spin" /></div>;
  if (tokenError || !tokenData) {
    return (
      <div className={shell}>
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4"><AlertTriangle className="w-7 h-7 text-red-500" /></div>
          <h2 className="text-xl font-bold text-slate-800 mb-2">{token ? "Invite link invalid" : "Sign-up unavailable"}</h2>
          <p className="text-slate-500 text-sm">{tokenError}</p>
          <p className="mt-4 text-xs text-slate-400">{token ? "If you believe this is an error, please contact your club registrar for a new link." : "Please contact the club to join."}</p>
        </div>
      </div>
    );
  }

  const { clubName, seasonYear } = tokenData;
  const pick = (key: keyof ClubLists, name: string, v: string, on: (v: string) => void, placeholder: string, err?: string, required?: boolean) => (
    <Field label={name} required={required} error={err}><TypeaheadSelect ariaLabel={name} placeholder={placeholder} options={opts(lists[key])} value={v} onChange={on} /></Field>
  );
  const text = (name: string, k: keyof Form, o: { required?: boolean; type?: string; placeholder?: string; max?: number } = {}) => (
    <Field label={name} required={o.required} error={errors[k]}>
      <input className={INPUT} type={o.type ?? "text"} maxLength={o.max} placeholder={o.placeholder} value={String(f[k])} onChange={(e) => set(k, e.target.value as never)} />
    </Field>
  );
  const area = (name: string, k: keyof Form, placeholder: string) => (
    <Field label={name}><textarea className={INPUT} rows={2} maxLength={500} placeholder={placeholder} value={String(f[k])} onChange={(e) => set(k, e.target.value as never)} /></Field>
  );
  const row = (label: string, value: string) => value ? <div className="flex justify-between gap-3 text-sm"><dt className="text-slate-500">{label}</dt><dd className="text-right font-semibold text-slate-800">{value}</dd></div> : null;

  return (
    <div className="min-h-[60vh] rounded-3xl bg-slate-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-black text-slate-800">Join {clubName}</h1>
          <p className="text-slate-500 text-sm mt-1">{seasonYear} season registration</p>
        </div>

        <ol className="flex items-start justify-between mb-6" aria-label="Progress">
          {STEPS.map((s, i) => { const Icon = s.icon, done = i < step, active = i === step; return (
            <li key={s.label} className="flex flex-1 flex-col items-center gap-1" aria-current={active ? "step" : undefined}>
              <span className={`w-8 h-8 rounded-full flex items-center justify-center ${done ? "bg-teal-600 text-white" : active ? "bg-teal-100 text-teal-700 ring-2 ring-teal-500" : "bg-slate-100 text-slate-400"}`}>{done ? <CheckCircle className="w-4 h-4" /> : <Icon className="w-4 h-4" />}</span>
              <span className={`text-[11px] font-medium ${active ? "text-teal-700" : "text-slate-400"}`}>{s.label}</span>
            </li>); })}
        </ol>

        <div className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
          {step === 0 && <>
            <h2 className="text-lg font-bold text-slate-800">Personal details</h2>
            {pick("salutation", "Salutation", f.salutation, (v) => set("salutation", v), "Search…")}
            <div className="grid gap-4 sm:grid-cols-2">{text("First name", "firstName", { required: true })}{text("Last name", "lastName", { required: true })}</div>
            <div className="grid gap-4 sm:grid-cols-2">{text("Date of birth", "dateOfBirth", { required: true, type: "date" })}{pick("gender", "Gender", f.gender, (v) => set("gender", v), "Search…", errors.gender, true)}</div>
            <fieldset className="rounded-xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-semibold text-slate-700">Your photo <span className="font-normal text-slate-400">(optional, you can add one later in My Profile)</span></legend>
              <div className="flex flex-wrap items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview or one of our own avatars */}
                {f.photoUrl ? <img src={photoPreview || f.photoUrl} alt="Your chosen photo" className="h-20 w-20 rounded-full object-cover ring-2 ring-teal-500" /> : <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Camera className="h-7 w-7" aria-hidden="true" /></div>}
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">
                    {photoBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" aria-hidden="true" />}Upload a photo
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={photoBusy} onChange={(e) => { void choosePhoto(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {f.photoUrl && <button type="button" onClick={() => { set("photoUrl", ""); setPhotoPreview(""); }} className="ml-2 text-xs font-bold text-red-600 underline">Remove</button>}
                  {photoError && <p role="alert" className="text-xs text-red-600">{photoError}</p>}
                </div>
              </div>
              <p className="mt-3 text-xs font-semibold text-slate-500">Or choose an avatar</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {AVATARS.map((a, i) => (
                  <button key={a} type="button" aria-label={`Avatar ${i + 1}`} aria-pressed={f.photoUrl === a} onClick={() => { set("photoUrl", a); setPhotoPreview(""); }} className={`h-12 w-12 overflow-hidden rounded-full ${f.photoUrl === a ? "ring-2 ring-teal-500 ring-offset-2" : "opacity-80 hover:opacity-100"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- our own avatar files */}
                    <img src={a} alt="" className="h-full w-full" />
                  </button>))}
              </div>
            </fieldset>
          </>}
          {step === 1 && <>
            <h2 className="text-lg font-bold text-slate-800">Contact details</h2>
            {text("Email address", "email", { required: true, type: "email" })}
            <div className="grid gap-4 sm:grid-cols-2">{text("Mobile", "mobile", { type: "tel", placeholder: "04xx xxx xxx" })}{text("Phone", "phone", { type: "tel" })}</div>
          </>}
          {step === 2 && <>
            <h2 className="text-lg font-bold text-slate-800">Emergency contact</h2>
            <p className="text-sm text-slate-500">Someone we can call if there is an emergency.</p>
            {text("Name", "ecName", { required: true })}
            <div className="grid gap-4 sm:grid-cols-2">{pick("relationship", "Relationship", f.ecRelationship, (v) => set("ecRelationship", v), "Search…", errors.ecRelationship, true)}{text("Phone", "ecPhone", { required: true, type: "tel" })}</div>
            {text("Email", "ecEmail", { type: "email", placeholder: "optional" })}
          </>}
          {step === 3 && <>
            <h2 className="text-lg font-bold text-slate-800">Address</h2>
            {text("Street address", "street", { required: true })}
            <div className="grid gap-4 sm:grid-cols-2">{text("Suburb", "suburb", { required: true })}{pick("state", "State", f.state, (v) => set("state", v), "Search state…", errors.state, true)}</div>
            <div className="grid gap-4 sm:grid-cols-2">{text("Postcode", "postcode", { required: true, max: 4 })}{text("Country", "country")}</div>
          </>}
          {step === 4 && <>
            <h2 className="text-lg font-bold text-slate-800">Membership</h2>
            {typeOptions.length > 0 && pick("membershipType", "Membership type", f.membershipType, (v) => set("membershipType", v), "Search…", errors.membershipType, true)}
            {lists.membershipRole.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-slate-700 mb-1">What will you do at the club?<span className="text-red-500 ml-0.5">*</span></p>
                <p className="text-xs text-slate-500 mb-2">Choose everything that applies. Your fees depend on this and your age.</p>
                <div className="flex flex-wrap gap-2">
                  {lists.membershipRole.map((r) => { const on = f.membershipRoles.includes(r.id); return (
                    <button key={r.id} type="button" title={r.description || undefined} aria-pressed={on} onClick={() => set("membershipRoles", on ? f.membershipRoles.filter((x) => x !== r.id) : [...f.membershipRoles, r.id])} className={`rounded-full border-2 px-4 py-1.5 text-sm font-bold ${on ? "border-teal-500 bg-teal-50 text-teal-800" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>{r.name}</button>); })}
                </div>
                {f.membershipRoles.map((id) => lists.membershipRole.find((r) => r.id === id)?.description).filter(Boolean).length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-xs text-slate-500">{f.membershipRoles.map((id) => { const r = lists.membershipRole.find((x) => x.id === id); return r?.description ? <li key={id}><span className="font-semibold">{r.name}:</span> {r.description}</li> : null; })}</ul>
                )}
                {errors.membershipRoles && <p role="alert" className="mt-1 text-xs text-red-600">{errors.membershipRoles}</p>}
              </div>)}
            <div className="rounded-xl border border-slate-200 p-4" aria-live="polite">
              <p className="text-sm font-bold text-slate-800">Your registration fees{quote ? <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs text-teal-800">{quote.categoryLabel}</span> : null}</p>
              {!quote && !quoteError && <p className="mt-2 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Working out your fees…</p>}
              {quoteError && <p role="alert" className="mt-2 text-sm text-red-600">{quoteError}</p>}
              {quote && quote.lines.length === 0 && <p className="mt-2 text-sm text-slate-500">No registration fee applies.</p>}
              {quote && quote.lines.length > 0 && <>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {quote.lines.map((l) => (
                    <li key={l.itemId} className="flex items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-slate-700">{l.selectable ? <input type="checkbox" checked={keptFees[l.itemId] !== false} onChange={(e) => setKeptFees((k) => ({ ...k, [l.itemId]: e.target.checked }))} /> : <span className="w-4" />}{l.name}{!l.selectable && <span className="text-xs text-slate-400">(included)</span>}</label>
                      <span className="font-semibold text-slate-800">${l.amount.toFixed(2)}</span>
                    </li>))}
                </ul>
                <p className="mt-3 flex justify-between border-t pt-2 text-sm font-black text-slate-900"><span>Total{quote.lines.every((l) => l.gstIncluded) ? " (incl. GST)" : ""}</span><span>${payTotal.toFixed(2)} AUD</span></p>
              </>}
              {errors.fees && !quote && <p role="alert" className="mt-1 text-xs text-red-600">{errors.fees}</p>}
            </div>
          </>}
          {step === 5 && <>
            <h2 className="text-lg font-bold text-slate-800">Medical and insurance</h2>
            <p className="text-sm text-slate-500">All optional, but it helps us look after you. Only the club&apos;s registrar and medical staff can see it.</p>
            {area("Medical conditions", "conditions", "Anything we should know about")}
            {area("Medications", "medications", "Regular medications")}
            {area("Allergies", "allergies", "Allergies or reactions")}
            <div className="grid gap-4 sm:grid-cols-2">{text("Doctor's name", "doctorName")}{text("Doctor's phone", "doctorPhone", { type: "tel" })}</div>
            <div className="grid gap-4 sm:grid-cols-2">{pick("insurer", "Health insurance provider", f.insurer, (v) => set("insurer", v), "Search provider…")}{text("Insurance member number", "insurerNumber")}</div>
          </>}
          {step === 6 && <>
            <h2 className="text-lg font-bold text-slate-800">Review and confirm</h2>
            <dl className="space-y-1.5 rounded-xl bg-slate-50 p-4">
              {row("Name", `${label("salutation", f.salutation)} ${f.firstName} ${f.lastName}`.trim())}{row("Date of birth", f.dateOfBirth)}{row("Gender", label("gender", f.gender))}
              {row("Email", f.email)}{row("Mobile", f.mobile)}{row("Phone", f.phone)}
              {row("Emergency contact", `${f.ecName} (${label("relationship", f.ecRelationship)}) ${f.ecPhone}`)}
              {row("Address", `${f.street}, ${f.suburb} ${f.state} ${f.postcode}`)}
              {row("Membership type", f.membershipType ? label("membershipType", f.membershipType) : "")}{row("Doing at the club", f.membershipRoles.map((id) => label("membershipRole", id)).join(", "))}
              {row("Fee category", quote?.categoryLabel ?? "")}
              {row("Fees", payLines.length ? `${payLines.map((l) => l.name).join(", ")}: $${payTotal.toFixed(2)} AUD` : "No registration fee")}
              {row("Photo", f.photoUrl ? (f.photoUrl.startsWith("/avatars/") ? "Avatar chosen" : "Photo uploaded") : "Add one later in My Profile")}
              {row("Health insurer", f.insurer ? label("insurer", f.insurer) : "")}
            </dl>
            <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={f.consent} onChange={(e) => set("consent", e.target.checked)} />I confirm the details above are correct, and I agree to {clubName}&apos;s rules and to my details being kept by the club for my membership.</label>
            {errors.consent && <p role="alert" className="text-xs text-red-600">{errors.consent}</p>}
            {submitError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{submitError}</p>}
          </>}
        </div>

        <div className="flex items-center justify-between mt-5">
          <button type="button" onClick={back} disabled={step === 0} className="flex items-center gap-1 rounded-xl border-2 border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-40"><ChevronLeft className="w-4 h-4" />Back</button>
          {step < STEPS.length - 1
            ? <button type="button" onClick={next} className="flex items-center gap-1 rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white">Next<ChevronRight className="w-4 h-4" /></button>
            : <button type="button" onClick={submit} disabled={submitting} className="flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{submitting && <Loader2 className="w-4 h-4 animate-spin" />}{submitting ? "Submitting…" : "Submit registration"}</button>}
        </div>
      </div>
    </div>
  );
}
