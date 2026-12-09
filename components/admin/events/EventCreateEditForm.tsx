// components/admin/events/EventCreateEditForm.tsx
// Comprehensive 7-tab create / edit form for hockey association events.

"use client";

import {
  useState,
  useEffect,
  useRef,
  useCallback,
  ChangeEvent,
} from "react";
import {
  Loader2,
  X,
  Upload,
  ImageIcon,
  FileText,
  Calendar,
  MapPin,
  Building2,
  Users,
  ClipboardList,
  Phone,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { describeSharing, sharingOf } from "@/lib/sharing/reach";
import SiteHtmlEditor from "@/components/club-site/SiteHtmlEditor";
import EventMap, { hasMappablePlace, type EventMapPlace } from "@/components/events/EventMap";
import { descriptionToHtml } from "@/lib/utils/richText";

import type {
  Event,
  EventStatus,
  EventCategory,
  EventScope,
  EventVisibility,
  OrgType,
  CalendarPropagation,
} from "@/types/event";

import DocumentUploader, {
  type DocumentItem,
} from "@/components/admin/events/DocumentUploader";
import InlineDocumentViewer from "@/components/admin/events/InlineDocumentViewer";
import type { DocumentItem as ViewerDocItem } from "@/components/admin/events/InlineDocumentViewer";

import BackLink from "@/components/ui/BackLink";
// ── Props ─────────────────────────────────────────────────────────────────────

export interface EventCreateEditFormProps {
  /** If provided: editing existing event; if null: creating new */
  event?: Event | null;
  /** Pre-fill context from URL params */
  defaultScope?: "association" | "club" | "team";
  defaultScopeId?: string;
  defaultScopeName?: string;
  /** Called after successful save */
  onSaved?: (eventId: string) => void;
  onCancel?: () => void;
}

// ── Tab definitions ───────────────────────────────────────────────────────────

type TabId =
  | "general"
  | "schedule"
  | "location"
  | "organisation"
  | "media"
  | "registration"
  | "contact";

interface Tab {
  id: TabId;
  label: string;
  icon: React.ReactNode;
}

const TABS: Tab[] = [
  { id: "general",      label: "General",        icon: <ClipboardList size={15} /> },
  { id: "schedule",     label: "Schedule",        icon: <Calendar      size={15} /> },
  { id: "location",     label: "Location",        icon: <MapPin        size={15} /> },
  { id: "organisation", label: "Organisation",    icon: <Building2     size={15} /> },
  { id: "media",        label: "Media & Docs",    icon: <FileText      size={15} /> },
  { id: "registration", label: "Registration",    icon: <Users         size={15} /> },
  { id: "contact",      label: "Contact",         icon: <Phone         size={15} /> },
];

// ── Australian state options ──────────────────────────────────────────────────

const AU_STATES = ["QLD", "NSW", "VIC", "SA", "WA", "TAS", "NT", "ACT"] as const;

const AU_TIMEZONES = [
  { value: "Australia/Brisbane", label: "Queensland (Brisbane) — AEST" },
  { value: "Australia/Sydney",   label: "New South Wales (Sydney) — AEST/AEDT" },
  { value: "Australia/Melbourne",label: "Victoria (Melbourne) — AEST/AEDT" },
  { value: "Australia/Adelaide", label: "South Australia (Adelaide) — ACST/ACDT" },
  { value: "Australia/Perth",    label: "Western Australia (Perth) — AWST" },
  { value: "UTC",                label: "UTC" },
];

// ── Form state type ───────────────────────────────────────────────────────────

interface FormState {
  // General
  name: string;
  shortDescription: string;
  fullDescription: string;
  category: EventCategory | "";
  scope: EventScope | "";
  status: EventStatus | "";
  visibility: EventVisibility | "";
  tagsRaw: string;           // comma-separated input value
  tags: string[];
  ageGroup: string;
  gender: "all" | "men" | "women" | "mixed" | "";
  weatherDependent: boolean;
  cancelReason: string;

  // Schedule
  isAllDay: boolean;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  timezone: string;

  // Location
  location: string;
  isOnline: boolean;
  venueName: string;
  venueAddress: string;
  venueSuburb: string;
  venueState: string;
  venuePostcode: string;
  venueFieldNumber: string;

  // Organisation
  orgType: OrgType | "";
  orgName: string;
  associationId: string;
  clubId: string;
  teamIdsRaw: string;
  teamIds: string[];
  calendarPropagation: CalendarPropagation;
  sharing: { childAssociations: boolean; clubs: boolean };
  shareToSocial: boolean;

  // Media (file refs handled separately)
  currentFeaturedImage: string;   // URL if editing
  currentFlyer: string;           // URL if editing
  documents: DocumentItem[];

  // Registration
  requiresRegistration: boolean;
  registrationDeadline: string;
  maxParticipants: string;
  externalRegistrationUrl: string;
  waitlistEnabled: boolean;
  isFree: boolean;
  costAmount: string;
  costCurrency: string;
  costDescription: string;

  // Contact
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  contactRole: string;
  externalLink: string;
  ticketingUrl: string;
  livestreamUrl: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function isoToDateInput(iso?: string | null): string {
  if (!iso) return "";
  // "YYYY-MM-DD" from ISO like "2024-08-15T00:00:00.000Z"
  return iso.split("T")[0] ?? "";
}

function parseTags(raw: string): string[] {
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}

function buildInitialState(
  event: Event | null | undefined,
  defaultScope?: "association" | "club" | "team",
  defaultScopeId?: string,
  defaultScopeName?: string,
): FormState {
  if (event) {
    // Editing — pre-populate all fields from event prop
    return {
      name:              event.name ?? "",
      shortDescription:  event.shortDescription ?? "",
      fullDescription:   descriptionToHtml(event.fullDescription),
      category:          event.category ?? "",
      scope:             event.scope ?? "",
      status:            event.status ?? "",
      visibility:        event.visibility ?? "",
      tagsRaw:           (event.tags ?? []).join(", "),
      tags:              event.tags ?? [],
      ageGroup:          event.ageGroup ?? "",
      gender:            event.gender ?? "",
      weatherDependent:  event.weatherDependent ?? false,
      cancelReason:      event.cancelReason ?? "",

      isAllDay:   event.isAllDay ?? false,
      startDate:  isoToDateInput(event.startDate),
      endDate:    isoToDateInput(event.endDate),
      startTime:  event.startTime ?? "",
      endTime:    event.endTime ?? "",
      timezone:   event.timezone ?? "Australia/Brisbane",

      location:         event.location ?? "",
      isOnline:         false,
      venueName:        event.venue?.name ?? "",
      venueAddress:     event.venue?.address ?? "",
      venueSuburb:      event.venue?.suburb ?? "",
      venueState:       event.venue?.state ?? "",
      venuePostcode:    event.venue?.postcode ?? "",
      venueFieldNumber: event.venue?.fieldNumber ?? "",

      orgType:            (event.organization?.type ?? "") as OrgType | "",
      orgName:            event.organization?.name ?? "",
      associationId:      event.references?.associationId ?? "",
      clubId:             event.references?.clubId ?? event.organization?.clubId ?? "",
      teamIdsRaw:         (event.references?.teamNames ?? event.references?.teamIds ?? []).join(", "),
      teamIds:            event.references?.teamNames ?? event.references?.teamIds ?? [],
      calendarPropagation: event.calendarPropagation ?? "none",
      sharing: sharingOf(event),
      shareToSocial: false,

      currentFeaturedImage: event.images?.featured ?? "",
      currentFlyer:         event.flyer ?? "",
      documents:            (event.documents ?? []).map((d) => ({
        url:  d.url,
        name: d.name,
        type: d.type,
        size: d.size ?? 0,
      })),

      requiresRegistration:    event.requiresRegistration ?? false,
      registrationDeadline:    isoToDateInput(
        event.registrationConfig?.deadline
          ? String(event.registrationConfig.deadline)
          : undefined,
      ),
      maxParticipants:         event.registrationConfig?.maxParticipants
                                 ? String(event.registrationConfig.maxParticipants)
                                 : "",
      externalRegistrationUrl: event.registrationConfig?.url ?? "",
      waitlistEnabled:         event.registrationConfig?.waitlistEnabled ?? false,
      isFree:                  event.cost?.isFree ?? true,
      costAmount:              event.cost?.amount ? String(event.cost.amount) : "",
      costCurrency:            event.cost?.currency ?? "AUD",
      costDescription:         event.cost?.description ?? "",

      contactName:    event.contactPerson?.name ?? "",
      contactEmail:   event.contactPerson?.email ?? "",
      contactPhone:   event.contactPerson?.phone ?? "",
      contactRole:    event.contactPerson?.role ?? "",
      externalLink:   event.externalLink ?? "",
      ticketingUrl:   event.ticketingUrl ?? "",
      livestreamUrl:  event.livestreamUrl ?? "",
    };
  }

  // Creating — apply defaultScope pre-fills
  const base: FormState = {
    name: "", shortDescription: "", fullDescription: "",
    category: "", scope: "", status: "scheduled", visibility: "public",
    tagsRaw: "", tags: [], ageGroup: "", gender: "",
    weatherDependent: false, cancelReason: "",

    isAllDay: false, startDate: "", endDate: "", startTime: "", endTime: "",
    timezone: "Australia/Brisbane",

    location: "", isOnline: false,
    venueName: "", venueAddress: "", venueSuburb: "", venueState: "",
    venuePostcode: "", venueFieldNumber: "",

    orgType: "", orgName: "",
    associationId: "", clubId: "", teamIdsRaw: "", teamIds: [],
    calendarPropagation: "none",
    sharing: { childAssociations: false, clubs: false },
    shareToSocial: false,

    currentFeaturedImage: "", currentFlyer: "", documents: [],

    requiresRegistration: false,
    registrationDeadline: "", maxParticipants: "",
    externalRegistrationUrl: "", waitlistEnabled: false,
    isFree: true, costAmount: "", costCurrency: "AUD", costDescription: "",

    contactName: "", contactEmail: "", contactPhone: "", contactRole: "",
    externalLink: "", ticketingUrl: "", livestreamUrl: "",
  };

  if (defaultScope === "association") {
    base.orgType        = "association";
    base.orgName        = defaultScopeName ?? "";
    base.associationId  = defaultScopeId  ?? "";
  } else if (defaultScope === "club") {
    base.orgType   = "club";
    base.orgName   = defaultScopeName ?? "";
    base.clubId    = defaultScopeId  ?? "";
  } else if (defaultScope === "team") {
    base.orgType   = "team";
    base.orgName   = defaultScopeName ?? "";
    base.teamIdsRaw = defaultScopeName ?? "";
    base.teamIds    = defaultScopeName ? [defaultScopeName] : [];
  }

  return base;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)] border-b border-slate-200 pb-2 mb-4 mt-6 first:mt-0">
      {children}
    </h3>
  );
}

function FieldWrap({
  label,
  required,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={["flex flex-col gap-1", className].filter(Boolean).join(" ")}>
      <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 ml-0.5">
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </label>
      {children}
      {hint && !error && (
        <p className="text-[11px] text-slate-400 ml-0.5">{hint}</p>
      )}
      {error && (
        <p className="text-[11px] text-red-500 font-bold ml-0.5 flex items-center gap-1">
          <AlertCircle size={11} className="shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

/** An editor with nothing typed in it still holds markup such as <br> or empty paragraphs. */
const isEmptyHtml = (h: string) => !h.replace(/<(?!img|table|hr)[^>]*>|&nbsp;|\s/gi, "");

const INPUT_CLS =
  "w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 " +
  "placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--brand-ink,#06054e)]/30 focus:border-[var(--brand-ink,#06054e)] " +
  "transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed";

const TEXTAREA_CLS =
  "w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 " +
  "placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-[var(--brand-ink,#06054e)]/30 focus:border-[var(--brand-ink,#06054e)] " +
  "transition-colors duration-150 resize-y";

const SELECT_CLS =
  "w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 " +
  "focus:outline-none focus:ring-2 focus:ring-[var(--brand-ink,#06054e)]/30 focus:border-[var(--brand-ink,#06054e)] " +
  "transition-colors duration-150 cursor-pointer";

function ToggleCheckbox({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex items-start gap-3 cursor-pointer group">
      <div className="relative mt-0.5 shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="sr-only peer"
        />
        <div
          className={[
            "w-10 h-6 rounded-full border-2 transition-colors duration-200",
            checked
              ? "bg-[var(--brand-frame,#06054e)] border-[var(--brand-ink,#06054e)]"
              : "bg-slate-200 border-slate-300 group-hover:border-slate-400",
          ].join(" ")}
        />
        <div
          className={[
            "absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200",
            checked ? "translate-x-4" : "translate-x-0",
          ].join(" ")}
        />
      </div>
      <div>
        <span className="text-sm font-bold text-slate-700">{label}</span>
        {description && (
          <p className="text-xs text-slate-400 mt-0.5">{description}</p>
        )}
      </div>
    </label>
  );
}

// ── Tag pill display ──────────────────────────────────────────────────────────

function TagPills({
  tags,
  onRemove,
}: {
  tags: string[];
  onRemove: (tag: string) => void;
}) {
  if (tags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {tags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[var(--brand-frame,#06054e)]/10 text-[var(--brand-ink,#06054e)] rounded-full text-xs font-bold"
        >
          {tag}
          <button
            type="button"
            onClick={() => onRemove(tag)}
            className="text-[var(--brand-ink,#06054e)]/60 hover:text-[var(--brand-ink,#06054e)] transition-colors"
            aria-label={`Remove tag ${tag}`}
          >
            <X size={11} />
          </button>
        </span>
      ))}
    </div>
  );
}

// ── Image uploader (inline) ───────────────────────────────────────────────────

interface ImageUploaderProps {
  currentUrl?: string;
  onFileSelect: (file: File | null) => void;
  selectedFile: File | null;
  accept?: string;
  maxMB?: number;
  label: string;
}

function ImageUploader({
  currentUrl,
  onFileSelect,
  selectedFile,
  accept = "image/jpeg,image/png,image/webp,image/gif",
  maxMB = 10,
  label,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) { setPreview(null); return; }
    const url = URL.createObjectURL(selectedFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (!file) { onFileSelect(null); return; }
    if (file.size > maxMB * 1024 * 1024) {
      setError(`File must be under ${maxMB} MB`);
      e.target.value = "";
      return;
    }
    onFileSelect(file);
  }

  const displayUrl = preview ?? currentUrl ?? null;

  return (
    <div className="space-y-3">
      {displayUrl && (
        <div className="relative w-full max-w-xs">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={displayUrl}
            alt={label}
            className="w-full h-40 object-cover rounded-xl border border-slate-200 shadow-sm"
          />
          {selectedFile && (
            <button
              type="button"
              onClick={() => { onFileSelect(null); setPreview(null); if (inputRef.current) inputRef.current.value = ""; }}
              className="absolute top-2 right-2 p-1 bg-white/90 rounded-full shadow text-slate-500 hover:text-red-500 transition-colors"
              aria-label="Remove selected image"
            >
              <X size={14} />
            </button>
          )}
          {currentUrl && !selectedFile && (
            <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-white/90 text-[10px] font-black uppercase text-slate-500 rounded-full shadow">
              Current
            </span>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-2 px-4 py-2.5 border-2 border-dashed border-slate-300 rounded-xl text-sm font-bold text-slate-500 hover:border-[var(--brand-ink,#06054e)] hover:text-[var(--brand-ink,#06054e)] transition-colors duration-150"
      >
        <Upload size={15} />
        {displayUrl ? "Replace Image" : "Upload Image"}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={handleChange}
        tabIndex={-1}
      />

      <p className="text-[11px] text-slate-400">
        JPG, PNG, WebP, GIF · max {maxMB} MB
      </p>

      {error && (
        <p className="text-xs text-red-500 font-bold flex items-center gap-1">
          <AlertCircle size={12} />
          {error}
        </p>
      )}
    </div>
  );
}

// ── PDF uploader (inline) ─────────────────────────────────────────────────────

function PdfUploader({
  currentUrl,
  onFileSelect,
  selectedFile,
  maxMB = 50,
}: {
  currentUrl?: string;
  onFileSelect: (file: File | null) => void;
  selectedFile: File | null;
  maxMB?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (!file) { onFileSelect(null); return; }
    if (file.size > maxMB * 1024 * 1024) {
      setError(`File must be under ${maxMB} MB`);
      e.target.value = "";
      return;
    }
    onFileSelect(file);
  }

  return (
    <div className="space-y-2">
      {currentUrl && !selectedFile && (
        <div className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
          <FileText size={16} className="text-red-500 shrink-0" />
          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-bold text-[var(--brand-ink,#06054e)] underline underline-offset-2 hover:text-amber-500 transition-colors truncate"
          >
            View current flyer
          </a>
        </div>
      )}

      {selectedFile && (
        <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl">
          <CheckCircle2 size={16} className="text-green-500 shrink-0" />
          <span className="text-sm font-bold text-green-700 truncate">{selectedFile.name}</span>
          <button
            type="button"
            onClick={() => { onFileSelect(null); if (inputRef.current) inputRef.current.value = ""; }}
            className="ml-auto p-1 text-green-400 hover:text-red-500 transition-colors"
            aria-label="Remove selected PDF"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-2 px-4 py-2.5 border-2 border-dashed border-slate-300 rounded-xl text-sm font-bold text-slate-500 hover:border-[var(--brand-ink,#06054e)] hover:text-[var(--brand-ink,#06054e)] transition-colors duration-150"
      >
        <Upload size={15} />
        {selectedFile || currentUrl ? "Replace PDF" : "Upload PDF Flyer"}
      </button>

      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="sr-only"
        onChange={handleChange}
        tabIndex={-1}
      />

      <p className="text-[11px] text-slate-400">PDF only · max {maxMB} MB</p>

      {error && (
        <p className="text-xs text-red-500 font-bold flex items-center gap-1">
          <AlertCircle size={12} />
          {error}
        </p>
      )}
    </div>
  );
}

// ── Validation ────────────────────────────────────────────────────────────────

interface FormErrors {
  name?: string;
  startDate?: string;
  orgType?: string;
  orgName?: string;
}

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};
  if (!form.name.trim())          errors.name      = "Event name is required";
  if (!form.startDate)            errors.startDate  = "Start date is required";
  if (!form.orgType)              errors.orgType    = "Organisation type is required";
  if (!form.orgName.trim())       errors.orgName    = "Organisation name is required";
  return errors;
}

// ── Main component ────────────────────────────────────────────────────────────

export default function EventCreateEditForm({
  event,
  defaultScope,
  defaultScopeId,
  defaultScopeName,
  onSaved,
  onCancel,
}: EventCreateEditFormProps) {
  const isEditing = Boolean(event?.id);

  const [form, setForm] = useState<FormState>(() =>
    buildInitialState(event, defaultScope, defaultScopeId, defaultScopeName),
  );

  // Opened from a club's admin: fill in that club's name and real id (the link only carries its slug/id).
  useEffect(() => {
    if (isEditing || defaultScope !== "club" || !defaultScopeId) return;
    let live = true;
    fetch(`/api/admin/clubs/${encodeURIComponent(defaultScopeId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const c = data?.club as { id?: string; name?: string; associationId?: string } | undefined;
        if (!live || !c) return;
        setForm((f) => ({
          ...f,
          orgName: f.orgName.trim() ? f.orgName : (c.name ?? ""),
          clubId: c.id || f.clubId,
          associationId: f.associationId || c.associationId || "",
        }));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [isEditing, defaultScope, defaultScopeId]);

  const [activeTab, setActiveTab] = useState<TabId>("general");
  const [errors, setErrors]       = useState<FormErrors>({});
  // Once saved the form locks and offers Edit / Postpone / Cancel; "Edit" unlocks it again.
  const [saved, setSaved] = useState<{ id: string; slug?: string } | null>(null);
  const [locked, setLocked] = useState(isEditing);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lifecycle, setLifecycle] = useState<null | "postpone" | "cancel">(null);
  const [lifeDate, setLifeDate] = useState("");
  const [lifeReason, setLifeReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [featuredImageFile, setFeaturedImageFile] = useState<File | null>(null);
  const [flyerFile, setFlyerFile] = useState<File | null>(null);
  const [viewingDoc, setViewingDoc] = useState<ViewerDocItem | null>(null);

  // Map preview follows the venue address once typing pauses.
  const [debouncedPlace, setDebouncedPlace] = useState<EventMapPlace | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedPlace({
      name: form.venueName, address: form.venueAddress, suburb: form.venueSuburb,
      state: form.venueState, postcode: form.venuePostcode, location: form.location,
    }), 600);
    return () => window.clearTimeout(t);
  }, [form.venueName, form.venueAddress, form.venueSuburb, form.venueState, form.venuePostcode, form.location]);

  // Re-sync when the event prop changes (e.g. parent refetch)
  useEffect(() => {
    setForm(buildInitialState(event, defaultScope, defaultScopeId, defaultScopeName));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id]);

  // ── Field helpers ─────────────────────────────────────────────────────────

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const handleTagsChange = useCallback((raw: string) => {
    set("tagsRaw", raw);
    set("tags", parseTags(raw));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function removeTag(tag: string) {
    const next = form.tags.filter((t) => t !== tag);
    set("tags", next);
    set("tagsRaw", next.join(", "));
  }

  function handleStartDateChange(val: string) {
    set("startDate", val);
    if (!form.endDate) set("endDate", val);
  }

  function handleTeamIdsChange(raw: string) {
    set("teamIdsRaw", raw);
    set("teamIds", parseTags(raw));
  }

  // ── Submit ────────────────────────────────────────────────────────────────

  async function handleSubmit(asDraft = false) {
    // "Save as Draft" keeps it hidden; "Save Event" publishes a draft (so it shows on the public site).
    const currentStatus = asDraft ? "draft" : (!form.status || form.status === "draft" ? "scheduled" : form.status);
    const formToValidate = { ...form, status: currentStatus as EventStatus };
    const validationErrors = validate(formToValidate);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      // Navigate to the first tab that has an error
      if (validationErrors.name)               setActiveTab("general");
      else if (validationErrors.startDate)     setActiveTab("schedule");
      else if (validationErrors.orgType || validationErrors.orgName) setActiveTab("organisation");
      const msg = `Can't save yet: ${Object.values(validationErrors).join("; ")}.`;
      setSaveError(msg);
      toast.error(msg);
      return;
    }

    setSaveError(null);
    setSubmitting(true);

    try {
      // Build the event JSON payload
      const payload = {
        name:             form.name.trim(),
        shortDescription: form.shortDescription.trim(),
        fullDescription:  isEmptyHtml(form.fullDescription) ? "" : form.fullDescription.trim(),
        category:         form.category || undefined,
        scope:            form.scope || undefined,
        status:           currentStatus,
        visibility:       form.visibility || "public",
        tags:             form.tags,
        ageGroup:         form.ageGroup.trim() || undefined,
        gender:           form.gender || undefined,
        weatherDependent: form.weatherDependent,
        cancelReason:     form.status === "cancelled" ? form.cancelReason.trim() : undefined,

        isAllDay:   form.isAllDay,
        startDate:  form.startDate,
        endDate:    form.endDate || undefined,
        startTime:  form.isAllDay ? undefined : form.startTime || undefined,
        endTime:    form.isAllDay ? undefined : form.endTime || undefined,
        timezone:   form.timezone,

        location:   form.location.trim() || undefined,
        isOnline:   form.isOnline,
        venue:      form.isOnline ? undefined : {
          name:        form.venueName.trim()        || undefined,
          address:     form.venueAddress.trim()     || undefined,
          suburb:      form.venueSuburb.trim()      || undefined,
          state:       form.venueState              || undefined,
          postcode:    form.venuePostcode.trim()    || undefined,
          fieldNumber: form.venueFieldNumber.trim() || undefined,
        },

        organization: {
          type: form.orgType,
          name: form.orgName.trim(),
        },
        references: {
          associationId: form.associationId.trim() || undefined,
          clubId:        form.clubId.trim()        || undefined,
          teamNames:     form.teamIds.length > 0 ? form.teamIds : undefined,
          // Older events keep the team ids they were saved with
          teamIds:       event?.references?.teamIds,
        },
        calendarPropagation: form.calendarPropagation,
        sharing: form.orgType === "association" ? form.sharing : undefined,
        shareToSocial: form.shareToSocial,

        // Documents are already uploaded URLs
        documents: form.documents,

        requiresRegistration: form.requiresRegistration,
        registrationConfig: form.requiresRegistration
          ? {
              deadline:        form.registrationDeadline || undefined,
              url:             form.externalRegistrationUrl.trim() || undefined,
              maxParticipants: form.maxParticipants ? Number(form.maxParticipants) : undefined,
              waitlistEnabled: form.waitlistEnabled,
            }
          : undefined,

        cost: {
          isFree:      form.isFree,
          amount:      !form.isFree && form.costAmount ? Number(form.costAmount) : undefined,
          currency:    form.costCurrency || "AUD",
          description: !form.isFree ? form.costDescription.trim() : undefined,
        },

        contactPerson: {
          name:  form.contactName.trim()  || undefined,
          email: form.contactEmail.trim() || undefined,
          phone: form.contactPhone.trim() || undefined,
          role:  form.contactRole.trim()  || undefined,
        },
        externalLink:  form.externalLink.trim()  || undefined,
        ticketingUrl:  form.ticketingUrl.trim()  || undefined,
        livestreamUrl: form.livestreamUrl.trim() || undefined,
      };

      const fd = new FormData();
      fd.append("event", JSON.stringify(payload));
      if (featuredImageFile) fd.append("featuredImage", featuredImageFile);
      if (flyerFile)         fd.append("flyer", flyerFile);

      const existingId = saved?.id ?? event?.id;
      const url    = existingId ? `/api/admin/events/${existingId}` : "/api/admin/events";
      const method = existingId ? "PUT" : "POST";

      const res = await fetch(url, { method, body: fd });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error ?? `Request failed (${res.status})`);
      }

      const data = await res.json() as { id?: string; slug?: string; event?: { id: string }; social?: { status: string; queued?: number; reason?: string } };
      const savedId = data.id ?? data.event?.id ?? existingId ?? "";

      setForm((f) => ({ ...f, status: currentStatus as EventStatus }));
      setSaved({ id: savedId, slug: data.slug ?? saved?.slug });
      setLocked(true);
      toast.success(existingId ? "Event updated." : "Event saved.");
      if (data.social) {
        if (data.social.status === "queued") toast.success(`Shared to ${data.social.queued} social media page${data.social.queued === 1 ? "" : "s"}.`);
        else if (data.social.status === "not-connected") toast.info("Not shared: no social media page is connected for this organisation yet.");
        else if (data.social.status === "not-public") toast.info("Not shared: only public events can be posted to social media.");
        else toast.info(`Not shared: ${data.social.reason ?? "you can't post for this organisation"}.`);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An unexpected error occurred";
      setSaveError(`Not saved: ${message}`);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  // ── Postpone / cancel a saved event ─────────────────────────────────────────

  async function applyLifecycle() {
    const id = saved?.id ?? event?.id;
    if (!id || !lifecycle) return;
    if (lifecycle === "postpone" && !lifeDate) { toast.error("Choose the new date."); return; }
    setSubmitting(true);
    try {
      const body = lifecycle === "postpone"
        ? { status: "postponed", postponedTo: lifeDate, postponeReason: lifeReason.trim() || undefined }
        : { status: "cancelled", cancelReason: lifeReason.trim() || undefined };
      const res = await fetch(`/api/admin/events/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        throw new Error(b?.error ?? `Request failed (${res.status})`);
      }
      setForm((f) => ({
        ...f,
        status: lifecycle === "postpone" ? "postponed" : "cancelled",
        ...(lifecycle === "postpone" ? { startDate: lifeDate, endDate: lifeDate } : { cancelReason: lifeReason.trim() }),
      }));
      setSaved((sv) => sv ?? { id });
      setLocked(true);
      setLifecycle(null);
      setLifeReason("");
      toast.success(lifecycle === "postpone" ? "Event postponed." : "Event cancelled.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Could not update the event");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Tab content ───────────────────────────────────────────────────────────

  function renderGeneral() {
    return (
      <div className="space-y-5">
        <SectionHeading>Basic Information</SectionHeading>

        <FieldWrap label="Event Name" required error={errors.name}>
          <input
            type="text"
            value={form.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="e.g. Ipswich Regional Hockey Championships"
            className={[INPUT_CLS, errors.name ? "border-red-400 focus:ring-red-300 focus:border-red-400" : ""].join(" ")}
          />
        </FieldWrap>

        <FieldWrap
          label="Short Description"
          hint={`${form.shortDescription.length}/150 characters — shown on event cards`}
        >
          <textarea
            value={form.shortDescription}
            maxLength={150}
            rows={2}
            onChange={(e) => set("shortDescription", e.target.value)}
            placeholder="One-liner shown in calendar and event cards…"
            className={TEXTAREA_CLS}
          />
        </FieldWrap>

        <FieldWrap label="Full Description" hint="Detailed event description shown in the event modal">
          <SiteHtmlEditor
            key={event?.id ?? "new"}
            value={form.fullDescription}
            onChange={(html) => set("fullDescription", html)}
            imageCategory={form.clubId.trim() ? `clubs/${form.clubId.trim()}/events` : form.associationId.trim() ? `associations/${form.associationId.trim()}` : undefined}
            minHeight={220}
          />
        </FieldWrap>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <FieldWrap label="Category">
            <select value={form.category} onChange={(e) => set("category", e.target.value as EventCategory)} className={SELECT_CLS}>
              <option value="">Select category…</option>
              <option value="competition">Competition</option>
              <option value="finals">Finals</option>
              <option value="representative">Representative</option>
              <option value="clinic">Clinic</option>
              <option value="officials">Officials</option>
              <option value="social">Social</option>
              <option value="training">Training</option>
              <option value="meeting">Meeting</option>
              <option value="other">Other</option>
            </select>
          </FieldWrap>

          <FieldWrap label="Scope">
            <select value={form.scope} onChange={(e) => set("scope", e.target.value as EventScope)} className={SELECT_CLS}>
              <option value="">Select scope…</option>
              <option value="city">City</option>
              <option value="regional">Regional</option>
              <option value="state">State</option>
              <option value="national">National</option>
              <option value="international">International</option>
            </select>
          </FieldWrap>

          <FieldWrap label="Status">
            <select value={form.status} onChange={(e) => set("status", e.target.value as EventStatus)} className={SELECT_CLS}>
              <option value="">Select status…</option>
              <option value="draft">Draft</option>
              <option value="scheduled">Scheduled</option>
              <option value="cancelled">Cancelled</option>
              <option value="postponed">Postponed</option>
              <option value="completed">Completed</option>
            </select>
          </FieldWrap>

          {/* Visibility — radio cards */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-black text-slate-600 uppercase tracking-wider mb-2">
              Visibility
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    value: "public" as const,
                    icon: "🌐",
                    title: "Public",
                    desc: "Anyone can see this event — no login required. Great for open registrations and community events.",
                    border: "border-green-400",
                    bg: "bg-green-50",
                    ring: "ring-green-400",
                  },
                  {
                    value: "members-only" as const,
                    icon: "👥",
                    title: "Members Only",
                    desc: "Visible to signed-in users only. Perfect for club training sessions and internal competitions.",
                    border: "border-blue-400",
                    bg: "bg-blue-50",
                    ring: "ring-blue-400",
                  },
                  {
                    value: "private" as const,
                    icon: "🔒",
                    title: "Private",
                    desc: "Admin and staff eyes only. Use for planning drafts or events that haven't been announced yet.",
                    border: "border-red-400",
                    bg: "bg-red-50",
                    ring: "ring-red-400",
                  },
                ] as const
              ).map((opt) => {
                const selected = (form.visibility || "public") === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => set("visibility", opt.value)}
                    className={[
                      "text-left rounded-xl border-2 p-3 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-offset-1",
                      selected
                        ? `${opt.border} ${opt.bg} ${opt.ring}`
                        : "border-slate-200 bg-white hover:border-slate-300",
                    ].join(" ")}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-lg leading-none">{opt.icon}</span>
                      <span className={`text-sm font-black ${selected ? "text-slate-900" : "text-slate-700"}`}>
                        {opt.title}
                      </span>
                      {selected && (
                        <span className="ml-auto text-[10px] font-black uppercase tracking-wide text-slate-500">✓ selected</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <FieldWrap label="Age Group" hint='e.g. "U12", "U18", "Open", "Masters 35+"'>
            <input type="text" value={form.ageGroup} onChange={(e) => set("ageGroup", e.target.value)} placeholder="Open" className={INPUT_CLS} />
          </FieldWrap>

          <FieldWrap label="Gender">
            <select value={form.gender} onChange={(e) => set("gender", e.target.value as FormState["gender"])} className={SELECT_CLS}>
              <option value="">Select gender…</option>
              <option value="all">All</option>
              <option value="men">Men</option>
              <option value="women">Women</option>
              <option value="mixed">Mixed</option>
            </select>
          </FieldWrap>
        </div>

        {form.status === "cancelled" && (
          <FieldWrap label="Cancellation Reason">
            <input
              type="text"
              value={form.cancelReason}
              onChange={(e) => set("cancelReason", e.target.value)}
              placeholder="Reason for cancellation…"
              className={INPUT_CLS}
            />
          </FieldWrap>
        )}

        <SectionHeading>Tags &amp; Options</SectionHeading>

        <FieldWrap label="Tags" hint="Separate with commas — e.g. junior, women, beginners">
          <input
            type="text"
            value={form.tagsRaw}
            onChange={(e) => handleTagsChange(e.target.value)}
            onBlur={() => handleTagsChange(form.tagsRaw)}
            placeholder="junior, women, beginners…"
            className={INPUT_CLS}
          />
          <TagPills tags={form.tags} onRemove={removeTag} />
        </FieldWrap>

        <ToggleCheckbox
          checked={form.weatherDependent}
          onChange={(v) => set("weatherDependent", v)}
          label="Weather Dependent"
          description="This event may be cancelled or modified based on weather conditions"
        />
      </div>
    );
  }

  function renderSchedule() {
    return (
      <div className="space-y-5">
        <SectionHeading>Date &amp; Time</SectionHeading>

        <ToggleCheckbox
          checked={form.isAllDay}
          onChange={(v) => set("isAllDay", v)}
          label="All Day Event"
          description="No specific start or end time — spans the entire day(s)"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <FieldWrap label="Start Date" required error={errors.startDate}>
            <input
              type="date"
              value={form.startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className={[INPUT_CLS, errors.startDate ? "border-red-400 focus:ring-red-300 focus:border-red-400" : ""].join(" ")}
            />
          </FieldWrap>

          <FieldWrap label="End Date" hint="Defaults to start date if left blank">
            <input
              type="date"
              value={form.endDate}
              min={form.startDate || undefined}
              onChange={(e) => set("endDate", e.target.value)}
              className={INPUT_CLS}
            />
          </FieldWrap>

          {!form.isAllDay && (
            <>
              <FieldWrap label="Start Time">
                <input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => set("startTime", e.target.value)}
                  className={INPUT_CLS}
                />
              </FieldWrap>

              <FieldWrap label="End Time">
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => set("endTime", e.target.value)}
                  className={INPUT_CLS}
                />
              </FieldWrap>
            </>
          )}
        </div>


        <SectionHeading>Who sees this event, and sharing</SectionHeading>

        {form.orgType === "association" ? (
          <FieldWrap label="Share this event down" hint="It always shows for this association. Choose who else lists it on their events pages. Tick both for global. Club events are never shared.">
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.sharing.childAssociations} onChange={(e) => set("sharing", { ...form.sharing, childAssociations: e.target.checked })} /> All associations reporting to this one</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.sharing.clubs} onChange={(e) => set("sharing", { ...form.sharing, clubs: e.target.checked })} /> All clubs reporting to this one</label>
              <p className="text-xs font-semibold text-slate-600">{describeSharing(form.sharing)}</p>
            </div>
          </FieldWrap>
        ) : (
          <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">This event is only shown for {form.orgType === "club" ? "this club" : "its organisation"}. It is not shared with any other club or association.</p>
        )}

        <label className="flex items-start gap-3 rounded-xl border-2 border-slate-200 p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={form.shareToSocial} onChange={(e) => set("shareToSocial", e.target.checked)} />
          <span>
            <strong>Share on social media</strong>
            <span className="block text-slate-600">Posts the event to the Facebook pages connected for this organisation when you save. If no page is connected yet, nothing is posted and you will be told.</span>
          </span>
        </label>

        <SectionHeading>Timezone</SectionHeading>

        <FieldWrap label="Timezone" hint="All times are stored and displayed in the selected timezone">
          <select
            value={form.timezone}
            onChange={(e) => set("timezone", e.target.value)}
            className={SELECT_CLS}
          >
            {AU_TIMEZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </FieldWrap>
      </div>
    );
  }

  function renderLocation() {
    // Wait for the person to stop typing before the map re-centres.
    const mapPlace = debouncedPlace && hasMappablePlace(debouncedPlace) ? debouncedPlace : null;
    return (
      <div className="space-y-5">
        <SectionHeading>Location</SectionHeading>

        <FieldWrap label="Simple Location" hint='Short display text, e.g. "Ipswich Hockey Centre"'>
          <input
            type="text"
            value={form.location}
            onChange={(e) => set("location", e.target.value)}
            placeholder="Ipswich Hockey Centre"
            className={INPUT_CLS}
          />
        </FieldWrap>

        <ToggleCheckbox
          checked={form.isOnline}
          onChange={(v) => set("isOnline", v)}
          label="Online / Virtual Event"
          description="This event takes place online — venue address fields will be hidden"
        />

        {!form.isOnline && (
          <>
            <SectionHeading>Detailed Venue <span className="text-slate-400 font-medium normal-case tracking-normal">(optional)</span></SectionHeading>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <FieldWrap label="Venue Name">
                <input type="text" value={form.venueName} onChange={(e) => set("venueName", e.target.value)} placeholder="Ipswich Hockey Centre" className={INPUT_CLS} />
              </FieldWrap>

              <FieldWrap label="Field / Court Number">
                <input type="text" value={form.venueFieldNumber} onChange={(e) => set("venueFieldNumber", e.target.value)} placeholder="Field 3" className={INPUT_CLS} />
              </FieldWrap>

              <FieldWrap label="Street Address" className="sm:col-span-2">
                <input type="text" value={form.venueAddress} onChange={(e) => set("venueAddress", e.target.value)} placeholder="123 Hockey Drive" className={INPUT_CLS} />
              </FieldWrap>

              <FieldWrap label="Suburb">
                <input type="text" value={form.venueSuburb} onChange={(e) => set("venueSuburb", e.target.value)} placeholder="Ipswich" className={INPUT_CLS} />
              </FieldWrap>

              <FieldWrap label="State">
                <select value={form.venueState} onChange={(e) => set("venueState", e.target.value)} className={SELECT_CLS}>
                  <option value="">Select state…</option>
                  {AU_STATES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </FieldWrap>

              <FieldWrap label="Postcode">
                <input type="text" value={form.venuePostcode} onChange={(e) => set("venuePostcode", e.target.value)} placeholder="4305" maxLength={4} className={INPUT_CLS} />
              </FieldWrap>
            </div>

            {mapPlace && (
              <div>
                <p className="mb-2 text-xs font-black uppercase tracking-wider text-slate-500">Map preview — shown on the event page</p>
                <EventMap place={mapPlace} />
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  function renderOrganisation() {
    return (
      <div className="space-y-5">
        <SectionHeading>Organisation Details</SectionHeading>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <FieldWrap label="Organisation Type" required error={errors.orgType}>
            <select
              value={form.orgType}
              onChange={(e) => set("orgType", e.target.value as OrgType)}
              className={[SELECT_CLS, errors.orgType ? "border-red-400 focus:ring-red-300 focus:border-red-400" : ""].join(" ")}
            >
              <option value="">Select type…</option>
              <option value="association">Association</option>
              <option value="club">Club</option>
              <option value="team">Team</option>
              <option value="competition">Competition</option>
            </select>
          </FieldWrap>

          <FieldWrap label={form.orgType === "club" ? "Club Name" : "Organisation Name"} required error={errors.orgName}>
            <input
              type="text"
              value={form.orgName}
              onChange={(e) => set("orgName", e.target.value)}
              placeholder="Ipswich Hockey Association"
              className={[INPUT_CLS, errors.orgName ? "border-red-400 focus:ring-red-300 focus:border-red-400" : ""].join(" ")}
            />
          </FieldWrap>

          <FieldWrap label="Teams" hint="Optional. Type team or division names, separated by commas — e.g. Div 1, Div 2" className="sm:col-span-2">
            <input
              type="text"
              value={form.teamIdsRaw}
              onChange={(e) => handleTeamIdsChange(e.target.value)}
              placeholder="Div 1, Div 2, Div 3…"
              className={INPUT_CLS}
            />
          </FieldWrap>
        </div>
      </div>
    );
  }

  function renderMedia() {
    return (
      <div className="space-y-8">
        <div>
          <SectionHeading>Featured Image</SectionHeading>
          <ImageUploader
            currentUrl={form.currentFeaturedImage || undefined}
            onFileSelect={setFeaturedImageFile}
            selectedFile={featuredImageFile}
            label="Featured Image"
          />
        </div>

        <div>
          <SectionHeading>Event Flyer (PDF)</SectionHeading>
          <PdfUploader
            currentUrl={form.currentFlyer || undefined}
            onFileSelect={setFlyerFile}
            selectedFile={flyerFile}
          />
        </div>

        <div>
          <SectionHeading>Additional Documents</SectionHeading>
          <p className="text-xs text-slate-400 mb-3">
            Attachments are uploaded immediately. Supported: PDF, Word, Excel, CSV, TXT, and images.
          </p>
          <DocumentUploader
            documents={form.documents}
            onChange={(docs) => set("documents", docs)}
            onView={(doc) => setViewingDoc(doc as ViewerDocItem)}
          />
        </div>
      </div>
    );
  }

  function renderRegistration() {
    return (
      <div className="space-y-5">
        <SectionHeading>Registration</SectionHeading>

        <ToggleCheckbox
          checked={form.requiresRegistration}
          onChange={(v) => set("requiresRegistration", v)}
          label="Requires Registration"
          description="Participants must register before attending this event"
        />

        {form.requiresRegistration && (
          <div className="space-y-5 pt-2 pl-1 border-l-2 border-[var(--brand-ink,#06054e)]/20 ml-1 pl-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <FieldWrap label="Registration Deadline">
                <input
                  type="date"
                  value={form.registrationDeadline}
                  max={form.startDate || undefined}
                  onChange={(e) => set("registrationDeadline", e.target.value)}
                  className={INPUT_CLS}
                />
              </FieldWrap>

              <FieldWrap label="Max Participants">
                <input
                  type="number"
                  min={1}
                  value={form.maxParticipants}
                  onChange={(e) => set("maxParticipants", e.target.value)}
                  placeholder="Unlimited"
                  className={INPUT_CLS}
                />
              </FieldWrap>

              <FieldWrap label="External Registration URL" hint="Link to external registration form or website" className="sm:col-span-2">
                <input
                  type="url"
                  value={form.externalRegistrationUrl}
                  onChange={(e) => set("externalRegistrationUrl", e.target.value)}
                  placeholder="https://…"
                  className={INPUT_CLS}
                />
              </FieldWrap>
            </div>

            <ToggleCheckbox
              checked={form.waitlistEnabled}
              onChange={(v) => set("waitlistEnabled", v)}
              label="Enable Waitlist"
              description="Allow participants to join a waitlist when the event is full"
            />
          </div>
        )}

        <SectionHeading>Cost</SectionHeading>

        <ToggleCheckbox
          checked={form.isFree}
          onChange={(v) => set("isFree", v)}
          label="This event is free"
          description="No cost to attend or register for this event"
        />

        {!form.isFree && (
          <div className="space-y-5 pt-2 border-l-2 border-amber-400/40 ml-1 pl-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <FieldWrap label="Amount (AUD)">
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.costAmount}
                  onChange={(e) => set("costAmount", e.target.value)}
                  placeholder="0.00"
                  className={INPUT_CLS}
                />
              </FieldWrap>

              <FieldWrap label="Currency">
                <input
                  type="text"
                  value={form.costCurrency}
                  onChange={(e) => set("costCurrency", e.target.value)}
                  placeholder="AUD"
                  maxLength={3}
                  className={INPUT_CLS}
                />
              </FieldWrap>

              <FieldWrap label="Cost Description" hint='e.g. "Members: $15, Non-members: $25"' className="sm:col-span-2">
                <input
                  type="text"
                  value={form.costDescription}
                  onChange={(e) => set("costDescription", e.target.value)}
                  placeholder="Members: $15, Non-members: $25"
                  className={INPUT_CLS}
                />
              </FieldWrap>
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderContact() {
    return (
      <div className="space-y-5">
        <SectionHeading>Contact Person</SectionHeading>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <FieldWrap label="Contact Name">
            <input type="text" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} placeholder="Jane Smith" className={INPUT_CLS} />
          </FieldWrap>

          <FieldWrap label="Role / Title">
            <input type="text" value={form.contactRole} onChange={(e) => set("contactRole", e.target.value)} placeholder="Event Coordinator" className={INPUT_CLS} />
          </FieldWrap>

          <FieldWrap label="Email">
            <input type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} placeholder="jane@example.com" className={INPUT_CLS} />
          </FieldWrap>

          <FieldWrap label="Phone">
            <input type="tel" value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} placeholder="+61 400 000 000" className={INPUT_CLS} />
          </FieldWrap>
        </div>

        <SectionHeading>Links</SectionHeading>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <FieldWrap label="External Link" hint="General info page or website">
            <input type="url" value={form.externalLink} onChange={(e) => set("externalLink", e.target.value)} placeholder="https://…" className={INPUT_CLS} />
          </FieldWrap>

          <FieldWrap label="Ticketing URL" hint="Link to purchase or collect tickets">
            <input type="url" value={form.ticketingUrl} onChange={(e) => set("ticketingUrl", e.target.value)} placeholder="https://…" className={INPUT_CLS} />
          </FieldWrap>

          <FieldWrap label="Livestream URL" hint="YouTube, Facebook Live, etc." className="sm:col-span-2">
            <input type="url" value={form.livestreamUrl} onChange={(e) => set("livestreamUrl", e.target.value)} placeholder="https://…" className={INPUT_CLS} />
          </FieldWrap>
        </div>
      </div>
    );
  }

  function renderTabContent() {
    switch (activeTab) {
      case "general":       return renderGeneral();
      case "schedule":      return renderSchedule();
      case "location":      return renderLocation();
      case "organisation":  return renderOrganisation();
      case "media":         return renderMedia();
      case "registration":  return renderRegistration();
      case "contact":       return renderContact();
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const pageTitle = isEditing ? `Edit: ${event!.name}` : "Create Event";

  return (
    <>
      {/* Inline document viewer overlay */}
      {viewingDoc && (
        <InlineDocumentViewer
          document={viewingDoc}
          isOpen={true}
          onClose={() => setViewingDoc(null)}
        />
      )}

      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 pb-32">

        {/* ── Page header ─────────────────────────────────────────────── */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-4">
          <BackLink onClick={onCancel}>Back to Events</BackLink>

          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-3xl font-black uppercase text-[var(--brand-ink,#06054e)] leading-tight">
                {pageTitle}
              </h1>
              {isEditing && (
                <p className="text-sm text-slate-500 mt-1 font-medium">
                  ID: {event!.id}
                </p>
              )}
            </div>

            {/* Quick status badge */}
            {form.status && (
              <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-[var(--brand-frame,#06054e)]/10 text-[var(--brand-ink,#06054e)] text-xs font-black uppercase tracking-wide mt-1">
                {form.status}
              </span>
            )}
          </div>
        </div>

        {/* ── Tab navigation ───────────────────────────────────────────── */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            {TABS.map((tab) => {
              const isActive  = activeTab === tab.id;
              const hasError  =
                (tab.id === "general"      && (errors.name))                       ||
                (tab.id === "schedule"     && errors.startDate)                    ||
                (tab.id === "organisation" && (errors.orgType || errors.orgName));

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={[
                    "inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-black uppercase tracking-wide whitespace-nowrap border transition-all duration-150 shrink-0",
                    isActive
                      ? "bg-[var(--brand-frame,#06054e)] text-white border-[var(--brand-ink,#06054e)] shadow-md"
                      : hasError
                      ? "bg-red-50 text-red-600 border-red-300 hover:border-red-400"
                      : "bg-white text-slate-500 border-slate-200 hover:border-[var(--brand-ink,#06054e)] hover:text-[var(--brand-ink,#06054e)]",
                  ].join(" ")}
                  aria-current={isActive ? "page" : undefined}
                >
                  {tab.icon}
                  {tab.label}
                  {hasError && !isActive && (
                    <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" aria-label="Has errors" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Tab content card ─────────────────────────────────────────── */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-4">
          {saveError && (
            <div role="alert" className="mb-4 rounded-2xl border border-red-300 bg-red-50 px-5 py-3 text-sm font-bold text-red-700">{saveError}</div>
          )}
          {locked && saved && (
            <div className="mb-4 rounded-2xl border border-green-300 bg-green-50 px-5 py-3 text-sm font-bold text-green-800">
              Saved as <span className="uppercase">{form.status}</span>.
              {form.status === "scheduled" || form.status === "postponed" ? " It now shows on the club's public events list and in the admin events list." : form.status === "draft" ? " Drafts stay hidden from the public until scheduled." : ""}
              {saved.slug && form.status !== "draft" && (
                <> <a href={`/competitions/events/${saved.slug}`} target="_blank" rel="noopener noreferrer" className="underline">View public page ↗</a></>
              )}
            </div>
          )}
          <div className="bg-white rounded-2xl shadow-xl p-6 sm:p-8" inert={locked} aria-disabled={locked}>
            {renderTabContent()}
          </div>
        </div>
      </div>

      {lifecycle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-black uppercase text-[var(--brand-ink,#06054e)]">{lifecycle === "postpone" ? "Postpone event" : "Cancel event"}</h2>
            {lifecycle === "postpone" && (
              <label className="mt-4 block text-xs font-black uppercase tracking-wider text-slate-500">New date
                <input type="date" value={lifeDate} onChange={(e) => setLifeDate(e.target.value)} className={INPUT_CLS + " mt-1"} />
              </label>
            )}
            <label className="mt-4 block text-xs font-black uppercase tracking-wider text-slate-500">Reason (optional)
              <textarea value={lifeReason} onChange={(e) => setLifeReason(e.target.value)} rows={3} className={INPUT_CLS + " mt-1"} />
            </label>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => setLifecycle(null)} disabled={submitting} className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-black uppercase text-slate-600">Back</button>
              <button type="button" onClick={applyLifecycle} disabled={submitting}
                className={`px-5 py-2 rounded-xl text-sm font-black uppercase text-white ${lifecycle === "cancel" ? "bg-red-600" : "bg-amber-600"} disabled:opacity-50`}>
                {submitting ? "Saving…" : lifecycle === "postpone" ? "Postpone" : "Cancel event"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Sticky action bar ────────────────────────────────────────────── */}
      <div className="fixed bottom-0 inset-x-0 md:left-64 z-[1000] bg-white/95 backdrop-blur-sm border-t border-slate-200 shadow-2xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3 justify-between flex-wrap">
          {/* Left: cancel */}
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-black uppercase text-slate-600 hover:bg-slate-50 hover:border-slate-400 transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>

          {/* Right: save / after saving: edit, postpone, cancel */}
          {locked ? (
            <div className="flex items-center gap-3 flex-wrap">
              <button type="button" onClick={() => setLocked(false)} disabled={submitting}
                className="px-5 py-2.5 rounded-xl border-2 border-slate-300 text-sm font-black uppercase text-slate-600 hover:border-[var(--brand-ink,#06054e)] hover:text-[var(--brand-ink,#06054e)] disabled:opacity-50">Edit</button>
              {form.status !== "cancelled" && form.status !== "completed" && (
                <>
                  <button type="button" onClick={() => { setLifeDate(form.startDate); setLifecycle("postpone"); }} disabled={submitting}
                    className="px-5 py-2.5 rounded-xl border-2 border-amber-400 text-sm font-black uppercase text-amber-700 hover:bg-amber-50 disabled:opacity-50">Postpone</button>
                  <button type="button" onClick={() => setLifecycle("cancel")} disabled={submitting}
                    className="px-5 py-2.5 rounded-xl border-2 border-red-400 text-sm font-black uppercase text-red-600 hover:bg-red-50 disabled:opacity-50">Cancel event</button>
                </>
              )}
              <button type="button" onClick={() => onSaved?.(saved?.id ?? event?.id ?? "")}
                className="px-6 py-2.5 rounded-xl bg-[var(--brand-frame,#06054e)] text-white text-sm font-black uppercase tracking-wide hover:opacity-90">Done</button>
            </div>
          ) : (
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => handleSubmit(true)}
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl border-2 border-slate-300 text-sm font-black uppercase text-slate-600 hover:border-[var(--brand-ink,#06054e)] hover:text-[var(--brand-ink,#06054e)] transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <span className="flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" />
                  Saving…
                </span>
              ) : (
                "Save as Draft"
              )}
            </button>

            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 text-white text-sm font-black uppercase tracking-wide transition-colors duration-150 shadow-md disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <CheckCircle2 size={15} />
                  Save
                </>
              )}
            </button>
          </div>
          )}
        </div>
      </div>
    </>
  );
}
