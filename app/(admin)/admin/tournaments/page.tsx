"use client";

// app/admin/tournaments/page.tsx
// Representative Tournament / Competition management

import { askConfirm } from "@/lib/ui/dialogs";
import { toast } from "sonner";
import { addId, parseIds, removeId } from "@/lib/tournaments/idList";
import PointsSystemEditor from "@/components/admin/PointsSystemEditor";
import BonusGoalRule from "@/components/admin/BonusGoalRule";
import TieBreakEditor from "@/components/admin/TieBreakEditor";
import { DEFAULT_LADDER_ORDER, type KnockoutStage, type LadderCriterion } from "@/lib/competitions/tieBreaks";
import { STANDARD_POINTS, withStandardPoints, type PointsSystem } from "@/lib/competitions/pointsSystem";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { sanitizeHtml } from "@/lib/utils/sanitize";
import {
  Trophy,
  Plus,
  Pencil,
  Trash2,
  MapPin,
  Calendar,
  X,
  Loader2,
  ChevronDown,
  AlertCircle,
  CalendarClock,
  DollarSign,
  Users,
  GitBranch,
  RefreshCw,
  ListOrdered,
  ExternalLink,
  Award,
} from "lucide-react";
import RichTextEditor from "@/app/(admin)/admin/components/RichTextEditor";
import type {
  Tournament,
  CreateTournamentRequest,
  TournamentDrawState,
  TournamentEntryEligibility,
  TournamentHostType,
} from "@/types/tournaments";
import { friday8WeeksBefore, getPeriodStatus } from "@/types/tournaments";
import { tournamentTitle } from "@/lib/tournaments/title";
import { getEligibilityRange } from "@/types/nominations";

// ─── Constants ────────────────────────────────────────────────────────────────

const CURRENT_YEAR = new Date().getFullYear().toString();

const STATUS_STYLES = {
  upcoming: "bg-blue-50 text-blue-700 border-blue-200",
  active: "bg-green-50 text-green-700 border-green-200",
  past: "bg-slate-50 text-slate-500 border-slate-200",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string) {
  if (!iso) return "—";
  return new Date(iso + "T00:00:00").toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function tournamentStatus(t: Tournament): "upcoming" | "active" | "past" {
  const today = new Date().toISOString().split("T")[0];
  if (today < t.startDate) return "upcoming";
  if (today > t.endDate) return "past";
  return "active";
}

// ─── Empty form state ─────────────────────────────────────────────────────────

type TournamentFormState = Omit<
  CreateTournamentRequest,
  | "season"
  | "hostType"
  | "hostId"
  | "brandingAssociationId"
  | "entryRules"
  | "pointsSystem"
  | "ladderOrder"
  | "knockoutTieBreak"
> & {
  pointsSystem: PointsSystem;
  ladderOrder: LadderCriterion[];
  knockoutTieBreak: KnockoutStage[];
  gender: string;
  nominationFee: number;
  hostType: TournamentHostType;
  hostId: string;
  brandingAssociationId: string;
  entryEligibility: TournamentEntryEligibility;
  allowedClubIdsText: string;
  maxTeamsInput: string;
  entryOpensAt: string;
  entryClosesAt: string;
  withdrawalDeadline: string;
  forfeitGoalsConceded: string;
  lateWithdrawalDays: string;
  lateWithdrawalFineDollars: string;
  participatingAssociationsText: string;
  minTeamsPerAssociation: string;
  playersDueDaysBefore: string;
  allowPlayerChanges: boolean;
  social: boolean;
  playersRequired: string;
  minPlayersToPlay: string;
  enforceFullComplement: boolean;
  fineIssuerAssociationId: string;
  /** Whole dollars; converted to cents for API. */
  entryFeeDollars: number;
  resultApprovalRequired: boolean;
  bonusGoal: boolean;
  /** Team tournament entry id, or "" if none. */
  championEntryId: string;
};

const EMPTY_FORM: TournamentFormState = {
  pointsSystem: { ...STANDARD_POINTS },
  ladderOrder: [...DEFAULT_LADDER_ORDER],
  knockoutTieBreak: [],
  ageGroup: "",
  gender: "mixed",
  title: "",
  startDate: "",
  endDate: "",
  location: "",
  additionalInfo: "",
  nominationFee: 0,
  hostType: "association",
  hostId: "",
  brandingAssociationId: "",
  entryEligibility: "branding_association_clubs",
  allowedClubIdsText: "",
  maxTeamsInput: "",
  entryOpensAt: "",
  entryClosesAt: "",
  withdrawalDeadline: "",
  forfeitGoalsConceded: "5",
  lateWithdrawalDays: "7",
  lateWithdrawalFineDollars: "",
  participatingAssociationsText: "",
  minTeamsPerAssociation: "1",
  playersDueDaysBefore: "4",
  allowPlayerChanges: true,
  social: false,
  playersRequired: "11",
  minPlayersToPlay: "7",
  enforceFullComplement: true,
  fineIssuerAssociationId: "",
  entryFeeDollars: 0,
  resultApprovalRequired: false,
  bonusGoal: false,
  championEntryId: "",
};

// ─── Modal ────────────────────────────────────────────────────────────────────

interface TournamentModalProps {
  season: string;
  ageGroups: string[];
  initial?: Tournament | null;
  onClose: () => void;
  onSaved: () => void;
}

function TournamentModal({
  season,
  ageGroups,
  initial,
  onClose,
  onSaved,
}: TournamentModalProps) {
  const isEdit = !!initial;
  const rulesLocked = isEdit && String(initial?.startDate ?? "9999").slice(0, 10) <= new Date().toISOString().slice(0, 10);

  // The title follows the house style until someone types their own
  const [titleEdited, setTitleEdited] = useState(!!initial);
  const [ageFrom, setAgeFrom] = useState(initial?.minAge != null ? String(initial.minAge) : "");
  const [ageTo, setAgeTo] = useState(initial?.minAge != null && initial?.maxAge != null ? String(initial.maxAge) : "");
  const [form, setForm] = useState<TournamentFormState>({
    ageGroup: initial?.ageGroup ?? "",
    gender: initial?.gender ?? "mixed",
    title: initial?.title ?? "",
    startDate: initial?.startDate ?? "",
    endDate: initial?.endDate ?? "",
    location: initial?.location ?? "",
    additionalInfo: initial?.additionalInfo ?? "",
    nominationFee: initial?.nominationFee ?? 0,
    hostType: initial?.hostType ?? "association",
    hostId: initial?.hostId ?? "",
    brandingAssociationId:
      initial?.brandingAssociationId ?? initial?.hostId ?? "",
    entryEligibility:
      initial?.entryRules?.entryEligibility ?? "branding_association_clubs",
    allowedClubIdsText: initial?.entryRules?.allowedClubIds?.join(", ") ?? "",
    maxTeamsInput:
      initial?.entryRules?.maxTeams != null
        ? String(initial.entryRules.maxTeams)
        : "",
    entryOpensAt: initial?.entryRules?.entryOpensAt?.slice(0, 10) ?? "",
    entryClosesAt: initial?.entryRules?.entryClosesAt?.slice(0, 10) ?? "",
    withdrawalDeadline:
      initial?.entryRules?.withdrawalDeadline?.slice(0, 10) ?? "",
    forfeitGoalsConceded: String(initial?.entryRules?.forfeitGoalsConceded ?? 5),
    lateWithdrawalDays: String(initial?.entryRules?.lateWithdrawalDays ?? 7),
    lateWithdrawalFineDollars: initial?.entryRules?.lateWithdrawalFineCents ? String(initial.entryRules.lateWithdrawalFineCents / 100) : "",
    participatingAssociationsText: initial?.entryRules?.participatingAssociationIds?.join(", ") ?? "",
    minTeamsPerAssociation: String(initial?.entryRules?.minTeamsPerAssociation ?? 1),
    playersDueDaysBefore: String(initial?.entryRules?.playersDueDaysBefore ?? 4),
    allowPlayerChanges: initial?.entryRules?.allowPlayerChanges ?? true,
    social: initial?.entryRules?.social ?? false,
    playersRequired: String(initial?.entryRules?.playersRequired ?? 11),
    minPlayersToPlay: String(initial?.entryRules?.minPlayersToPlay ?? 7),
    enforceFullComplement: initial?.entryRules?.enforceFullComplement ?? true,
    fineIssuerAssociationId: initial?.entryRules?.fineIssuerAssociationId ?? "",
    entryFeeDollars: initial?.entryRules?.entryFeeCents
      ? Math.round(initial.entryRules.entryFeeCents) / 100
      : 0,
    resultApprovalRequired: Boolean(initial?.resultApprovalRequired),
    bonusGoal: Boolean((initial as { bonusGoal?: boolean } | undefined)?.bonusGoal),
    championEntryId: initial?.championEntryId ?? "",
    pointsSystem: withStandardPoints(initial?.pointsSystem),
    ladderOrder: ((initial as { ladderOrder?: LadderCriterion[] } | undefined)?.ladderOrder) ?? [...DEFAULT_LADDER_ORDER],
    knockoutTieBreak: ((initial as { knockoutTieBreak?: KnockoutStage[] } | undefined)?.knockoutTieBreak) ?? [],
  });
  const [entryOptions, setEntryOptions] = useState<
    { entryId: string; teamName: string }[]
  >([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [assocOptions, setAssocOptions] = useState<{ id: string; name: string }[]>(
    [],
  );
  const [clubOptions, setClubOptions] = useState<{ id: string; name: string }[]>(
    [],
  );

  const tournamentApiId = initial?._id ?? initial?.tournamentId ?? "";
  const [drawSnap, setDrawSnap] = useState<TournamentDrawState | null>(null);
  const [drawBusy, setDrawBusy] = useState(false);
  const [drawSectionError, setDrawSectionError] = useState("");
  type DrawGenKind =
    | "snake_pools"
    | "single_elimination"
    | "pools_then_knockout"
    | "division_ranked_snake_pools"
    | "division_playoff_skeleton";
  const [genKind, setGenKind] = useState<DrawGenKind>("snake_pools");
  const [genPoolCount, setGenPoolCount] = useState("4");
  const [genRandom, setGenRandom] = useState(false);
  const [importSeasonCompetitionId, setImportSeasonCompetitionId] = useState("");
  const [importPublishedOnly, setImportPublishedOnly] = useState(true);
  type DivisionDraftRow = {
    divisionId: string;
    label: string;
    maxTeams: string;
    entryIdsText: string;
    poolCountGen: string;
  };
  const [divRows, setDivRows] = useState<DivisionDraftRow[]>([
    {
      divisionId: "division-1",
      label: "Division 1",
      maxTeams: "",
      entryIdsText: "",
      poolCountGen: "4",
    },
  ]);
  const [playoffDivisionId, setPlayoffDivisionId] = useState("");
  const [playoffTpl, setPlayoffTpl] = useState<
    | "none"
    | "same_place_parallel"
    | "qf_top_two_four_pools"
    | "semis_top_two_two_pools"
    | "pool_winners_cross_pairs"
  >("qf_top_two_four_pools");
  const [samePlaceMax, setSamePlaceMax] = useState("4");

  useEffect(() => {
    setPlayoffDivisionId("");
  }, [tournamentApiId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [aRes, cRes] = await Promise.all([
          fetch("/api/admin/associations?simple=true&limit=400&status=active"),
          fetch("/api/admin/clubs?simple=true&limit=600&status=active"),
        ]);
        const aJson = aRes.ok ? await aRes.json() : {};
        const cJson = cRes.ok ? await cRes.json() : {};
        if (cancelled) return;
        setAssocOptions(aJson.associations ?? []);
        setClubOptions(
          (cJson.clubs ?? []).map((c: { id: string; name: string }) => ({
            id: c.id,
            name: c.name,
          })),
        );
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isEdit || !tournamentApiId) return;
    let cancelled = false;
    (async () => {
      setDrawBusy(true);
      setDrawSectionError("");
      try {
        const r = await fetch(
          `/api/admin/tournaments/${encodeURIComponent(tournamentApiId)}/draw`,
        );
        const j = await r.json();
        if (cancelled) return;
        if (!r.ok) {
          setDrawSectionError(typeof j.error === "string" ? j.error : "Could not load draw");
          setDrawSnap(null);
          return;
        }
        setDrawSnap(j.draw ?? null);
      } catch {
        if (!cancelled) {
          setDrawSectionError("Could not load draw");
          setDrawSnap(null);
        }
      } finally {
        if (!cancelled) setDrawBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, tournamentApiId]);

  useEffect(() => {
    if (!drawSnap) return;
    if (drawSnap.structure === "multi_division" && drawSnap.divisions?.length) {
      setDivRows(
        drawSnap.divisions.map((d) => ({
          divisionId: d.divisionId,
          label: d.label,
          maxTeams: d.maxTeams != null ? String(d.maxTeams) : "",
          entryIdsText: d.entryIds.join(", "),
          poolCountGen: "4",
        })),
      );
      setPlayoffDivisionId((prev) => {
        if (prev) return prev;
        return drawSnap.divisions![0]!.divisionId;
      });
    }
  }, [drawSnap, tournamentApiId]);

  useEffect(() => {
    if (isEdit) return;
    let cancelled = false;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.user) return;
        const u = data.user as {
          associationId?: string | null;
          clubId?: string | null;
        };
        setForm((f) => {
          if (f.hostId) return f;
          if (u.associationId) {
            return {
              ...f,
              hostType: "association",
              hostId: u.associationId,
              brandingAssociationId: u.associationId,
            };
          }
          if (u.clubId) {
            return { ...f, hostType: "club", hostId: u.clubId, brandingAssociationId: "" };
          }
          return f;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit || !tournamentApiId) return;
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch(
          `/api/admin/tournaments/${encodeURIComponent(tournamentApiId)}?includeEntries=1`,
        );
        const j = (await r.json()) as { entries?: { entryId: string; teamName: string }[] };
        if (!cancelled && r.ok && Array.isArray(j.entries)) setEntryOptions(j.entries);
      } catch {
        if (!cancelled) setEntryOptions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, tournamentApiId]);

  // Choosing an age group fills its default age band (editable, e.g. women's masters 35+)
  function chooseAgeGroup(g: string) {
    const r = getEligibilityRange(g);
    setAgeFrom(r ? String(r.minAge) : "");
    setAgeTo(r && r.maxAge != null ? String(r.maxAge) : "");
    setForm((f) => ({ ...f, ageGroup: g }));
  }

  // Keep the title in house style: [YEAR] [AGE] [GENDER] Championships - [LOCATION]
  useEffect(() => {
    if (titleEdited || !form.ageGroup) return;
    const from = parseInt(ageFrom, 10);
    setForm((f) => ({ ...f, title: tournamentTitle({ season, ageGroup: f.ageGroup, gender: f.gender, location: f.location, minAge: Number.isNaN(from) ? undefined : from }) }));
  }, [titleEdited, season, form.ageGroup, form.gender, form.location, ageFrom]);

  // Auto-fill end date when start date changes (end = start + 4 days by default)
  const handleStartDateChange = (val: string) => {
    setForm((prev) => {
      const newForm = { ...prev, startDate: val };
      if (!prev.endDate && val) {
        const d = new Date(val + "T00:00:00");
        d.setDate(d.getDate() + 4);
        newForm.endDate = d.toISOString().split("T")[0];
      }
      return newForm;
    });
  };

  async function handleSave() {
    setError("");
    if (
      !form.ageGroup ||
      !form.title ||
      !form.startDate ||
      !form.endDate ||
      !form.location
    ) {
      setError("Please fill in all required fields.");
      return;
    }
    if (!form.hostId.trim()) {
      setError("Select or enter a host (association or club).");
      return;
    }
    if (form.endDate < form.startDate) {
      setError("End date must be on or after start date.");
      return;
    }
    if (
      form.entryEligibility === "explicit_clubs" &&
      !form.allowedClubIdsText.trim()
    ) {
      setError("Explicit club list: enter at least one club id (comma-separated).");
      return;
    }
    if (form.maxTeamsInput.trim()) {
      const n = parseInt(form.maxTeamsInput, 10);
      if (Number.isNaN(n) || n < 1) {
        setError("Max teams must be a positive integer or left blank for no cap.");
        return;
      }
    }

    setSaving(true);
    try {
      const url = isEdit
        ? `/api/admin/tournaments/${initial!._id ?? initial!.tournamentId}`
        : "/api/admin/tournaments";
      const method = isEdit ? "PUT" : "POST";

      const payload: Record<string, unknown> = {
        ageGroup: form.ageGroup,
        gender: form.gender,
        title: form.title,
        startDate: form.startDate,
        endDate: form.endDate,
        location: form.location,
        additionalInfo: form.additionalInfo,
        nominationFee: form.nominationFee,
        ...(ageFrom.trim() && !Number.isNaN(parseInt(ageFrom, 10)) ? { minAge: parseInt(ageFrom, 10), maxAge: ageTo.trim() && !Number.isNaN(parseInt(ageTo, 10)) ? parseInt(ageTo, 10) : null } : {}),
        hostType: form.hostType,
        hostId: form.hostId.trim(),
        season,
      };
      if (form.hostType === "association") {
        const b = form.brandingAssociationId.trim();
        if (b && b !== form.hostId.trim()) {
          payload.brandingAssociationId = b;
        }
      }

      const maxTeamsParsed = form.maxTeamsInput.trim()
        ? parseInt(form.maxTeamsInput, 10)
        : null;
      payload.entryRules = {
        entryEligibility: form.entryEligibility,
        allowedClubIds: form.allowedClubIdsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        maxTeams: maxTeamsParsed,
        entryOpensAt: form.entryOpensAt.trim() || null,
        entryClosesAt: form.entryClosesAt.trim() || null,
        withdrawalDeadline: form.withdrawalDeadline.trim() || null,
        forfeitGoalsConceded: Math.max(0, parseInt(form.forfeitGoalsConceded, 10) || 0),
        lateWithdrawalDays: Math.max(0, parseInt(form.lateWithdrawalDays, 10) || 0),
        lateWithdrawalFineCents: Math.max(0, Math.round((Number(form.lateWithdrawalFineDollars) || 0) * 100)),
        participatingAssociationIds: form.participatingAssociationsText.split(",").map((s) => s.trim()).filter(Boolean),
        minTeamsPerAssociation: Math.max(0, parseInt(form.minTeamsPerAssociation, 10) || 0),
        playersDueDaysBefore: Math.max(0, parseInt(form.playersDueDaysBefore, 10) || 0),
        allowPlayerChanges: form.allowPlayerChanges,
        social: form.social,
        playersRequired: Math.max(1, parseInt(form.playersRequired, 10) || 11),
        minPlayersToPlay: Math.max(1, parseInt(form.minPlayersToPlay, 10) || 7),
        enforceFullComplement: form.enforceFullComplement,
        fineIssuerAssociationId: form.fineIssuerAssociationId.trim(),
        entryFeeCents:
          form.entryFeeDollars > 0
            ? Math.round(form.entryFeeDollars * 100)
            : null,
      };

      payload.pointsSystem = form.pointsSystem;
      payload.ladderOrder = form.ladderOrder;
      payload.knockoutTieBreak = form.knockoutTieBreak;
      payload.resultApprovalRequired = form.resultApprovalRequired;
      payload.bonusGoal = form.bonusGoal;
      payload.championEntryId = form.championEntryId.trim()
        ? form.championEntryId.trim()
        : null;

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        setError(err.error ?? "Save failed");
        return;
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function refreshDrawFromServer() {
    if (!tournamentApiId) return;
    setDrawBusy(true);
    setDrawSectionError("");
    try {
      const r = await fetch(
        `/api/admin/tournaments/${encodeURIComponent(tournamentApiId)}/draw`,
      );
      const j = await r.json();
      if (!r.ok) {
        setDrawSectionError(typeof j.error === "string" ? j.error : "Could not load draw");
        return;
      }
      setDrawSnap(j.draw ?? null);
    } catch {
      setDrawSectionError("Could not load draw");
    } finally {
      setDrawBusy(false);
    }
  }

  function buildPlayoffTemplatePayload():
    | { type: "none" }
    | { type: "same_place_parallel"; maxPlace: number }
    | { type: "qf_top_two_four_pools"; pairing: "a1_b2_b1_a2_c1_d2_d1_c2" }
    | { type: "semis_top_two_two_pools" }
    | { type: "pool_winners_cross_pairs" } {
    switch (playoffTpl) {
      case "none":
        return { type: "none" };
      case "same_place_parallel": {
        const n = parseInt(samePlaceMax, 10);
        return { type: "same_place_parallel", maxPlace: Number.isNaN(n) ? 1 : n };
      }
      case "qf_top_two_four_pools":
        return {
          type: "qf_top_two_four_pools",
          pairing: "a1_b2_b1_a2_c1_d2_d1_c2",
        };
      case "semis_top_two_two_pools":
        return { type: "semis_top_two_two_pools" };
      case "pool_winners_cross_pairs":
        return { type: "pool_winners_cross_pairs" };
      default:
        return { type: "none" };
    }
  }

  async function saveDivisionsLayout() {
    if (!tournamentApiId || !drawSnap) return;
    setDrawBusy(true);
    setDrawSectionError("");
    try {
      const mergedDivs = divRows
        .filter((r) => r.divisionId.trim() && r.label.trim())
        .map((row) => {
          const id = row.divisionId.trim();
          const existing = drawSnap.divisions?.find((d) => d.divisionId === id);
          const maxT = row.maxTeams.trim();
          return {
            divisionId: id,
            label: row.label.trim(),
            maxTeams: maxT ? parseInt(maxT, 10) : null,
            entryIds: row.entryIdsText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            ...(existing && {
              pools: existing.pools,
              knockoutMatches: existing.knockoutMatches,
              poolPhase: existing.poolPhase,
              afterPools: existing.afterPools,
            }),
          };
        });
      if (!mergedDivs.length) {
        setDrawSectionError("Add at least one division with id and label.");
        return;
      }
      const r = await fetch(
        `/api/admin/tournaments/${encodeURIComponent(tournamentApiId)}/draw`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            structure: "multi_division",
            format: "multi_division",
            divisions: mergedDivs,
            pools: [],
            knockoutMatches: [],
          }),
        },
      );
      const j = await r.json();
      if (!r.ok) {
        setDrawSectionError(typeof j.error === "string" ? j.error : "Save failed");
        return;
      }
      setDrawSnap(j.draw ?? null);
    } catch {
      setDrawSectionError("Save failed");
    } finally {
      setDrawBusy(false);
    }
  }

  async function runDrawGenerate() {
    if (!tournamentApiId) return;
    setDrawBusy(true);
    setDrawSectionError("");
    try {
      let body: Record<string, unknown>;

      if (genKind === "division_ranked_snake_pools") {
        const divisionsPayload = divRows
          .filter((r) => r.divisionId.trim())
          .map((r) => ({
            divisionId: r.divisionId.trim(),
            poolCount: parseInt(r.poolCountGen, 10),
          }))
          .filter((x) => !Number.isNaN(x.poolCount) && x.poolCount >= 1);
        if (!divisionsPayload.length) {
          setDrawSectionError(
            "Each division needs a pool count (1–16). Save division entry lists first.",
          );
          return;
        }
        body = {
          kind: genKind,
          divisions: divisionsPayload,
          randomizeOrder: genRandom,
        };
      } else if (genKind === "division_playoff_skeleton") {
        const divId = playoffDivisionId.trim();
        if (!divId) {
          setDrawSectionError("Select a division for the playoff skeleton.");
          return;
        }
        body = {
          kind: genKind,
          divisionId: divId,
          playoffTemplate: buildPlayoffTemplatePayload(),
          randomizeOrder: false,
        };
      } else {
        const poolCount =
          genKind === "single_elimination"
            ? undefined
            : parseInt(genPoolCount, 10);
        if (genKind !== "single_elimination") {
          if (Number.isNaN(poolCount ?? NaN) || (poolCount ?? 0) < 1) {
            setDrawSectionError("Enter a pool count between 1 and 16.");
            return;
          }
          if (genKind === "pools_then_knockout" && (poolCount ?? 0) < 2) {
            setDrawSectionError("Pools + cross-pool winners needs at least 2 pools.");
            return;
          }
        }
        body = {
          kind: genKind,
          poolCount,
          randomizeOrder: genRandom,
        };
      }

      const r = await fetch(
        `/api/admin/tournaments/${encodeURIComponent(tournamentApiId)}/draw/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const j = await r.json();
      if (!r.ok) {
        setDrawSectionError(typeof j.error === "string" ? j.error : "Generate failed");
        return;
      }
      setDrawSnap(j.draw ?? null);
    } catch {
      setDrawSectionError("Generate failed");
    } finally {
      setDrawBusy(false);
    }
  }

  async function runImportSeeds() {
    if (!tournamentApiId) return;
    const scid = importSeasonCompetitionId.trim();
    if (!scid) {
      setDrawSectionError("Enter a season competition id to import seeds.");
      return;
    }
    setDrawBusy(true);
    setDrawSectionError("");
    try {
      const r = await fetch(
        `/api/admin/tournaments/${encodeURIComponent(tournamentApiId)}/draw/import-seeds`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            seasonCompetitionId: scid,
            publishedFixturesOnly: importPublishedOnly,
          }),
        },
      );
      const j = await r.json();
      if (!r.ok) {
        setDrawSectionError(typeof j.error === "string" ? j.error : "Import failed");
        return;
      }
      setDrawSnap(j.draw ?? null);
    } catch {
      setDrawSectionError("Import failed");
    } finally {
      setDrawBusy(false);
    }
  }

  // Computed nomination close date (preview)
  const nominationClose = form.startDate ? friday8WeeksBefore(form.startDate) : null;

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center p-6 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl my-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between px-8 py-6 border-b-4 border-[var(--brand-ink,#06054e)] rounded-t-3xl">
          <div className="flex items-center gap-3">
            <Trophy size={22} className="text-yellow-500" />
            <h2 className="text-xl font-black uppercase text-[var(--brand-ink,#06054e)]">
              {isEdit ? "Edit Tournament" : "Add Tournament"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-8 py-6 space-y-5">
          {error && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm font-semibold">
              <AlertCircle size={16} />
              {error}
            </div>
          )}

          {/* D1 — Host */}
          <div className="rounded-2xl border-2 border-slate-100 bg-slate-50/80 p-4 space-y-4">
            <p className="text-xs font-black uppercase text-slate-500">
              Host & permissions <span className="text-red-500">*</span>
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Tournaments are scoped to an <strong>association</strong> or <strong>club</strong> host.
              Only users with access to that host (or parent association for club events) can edit or delete.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Host type
                </label>
                <select
                  value={form.hostType}
                  onChange={(e) => {
                    const ht = e.target.value as TournamentHostType;
                    setForm((f) => ({
                      ...f,
                      hostType: ht,
                      hostId: "",
                      brandingAssociationId: ht === "association" ? "" : "",
                    }));
                  }}
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)]"
                >
                  <option value="association">Association</option>
                  <option value="club">Club</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  {form.hostType === "association" ? "Host association" : "Host club"}
                </label>
                <select
                  value={form.hostId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setForm((f) => ({
                      ...f,
                      hostId: id,
                      brandingAssociationId:
                        f.hostType === "association" ? id : f.brandingAssociationId,
                    }));
                  }}
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)]"
                >
                  <option value="">Select…</option>
                  {(form.hostType === "association" ? assocOptions : clubOptions).map(
                    (o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>
            {form.hostType === "association" && (
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Branding / permission association (optional)
                </label>
                <p className="text-[11px] text-slate-400 mb-1">
                  Defaults to the host. Choose a parent association if branding and RBAC should follow a different org node.
                </p>
                <select
                  value={
                    form.brandingAssociationId === form.hostId
                      ? ""
                      : form.brandingAssociationId
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    setForm((f) => ({
                      ...f,
                      brandingAssociationId: v || f.hostId,
                    }));
                  }}
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)]"
                >
                  <option value="">Same as host</option>
                  {assocOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Age group */}
          <div>
            <label className="block text-xs font-black uppercase text-slate-500 mb-1">
              Age Group <span className="text-red-500">*</span>
            </label>
            <select
              value={form.ageGroup}
              onChange={(e) => chooseAgeGroup(e.target.value)}
              className="w-full px-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)] focus:border-[var(--brand-ink,#06054e)] focus:outline-none"
            >
              <option value="">Select age group…</option>
              {ageGroups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          {/* Age band: defaults from the age group, editable per tournament */}
          {form.ageGroup && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-black uppercase text-slate-500 mb-1">Age from (in {season})</label>
                <input type="number" min={5} max={99} value={ageFrom} onChange={(e) => setAgeFrom(e.target.value)}
                  className="w-full px-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none" />
              </div>
              <div>
                <label className="block text-xs font-black uppercase text-slate-500 mb-1">Age to (blank = no upper limit)</label>
                <input type="number" min={5} max={99} value={ageTo} onChange={(e) => setAgeTo(e.target.value)}
                  className="w-full px-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none" />
              </div>
              <p className="col-span-2 -mt-2 text-[11px] text-slate-400">Women&apos;s and men&apos;s masters can use different bands; this tournament&apos;s band decides who can nominate.</p>
            </div>
          )}

          {/* Gender */}
          <div>
            <label className="block text-xs font-black uppercase text-slate-500 mb-1">
              Tournament Gender
            </label>
            <div className="flex gap-2">
              {(["mixed", "male", "female"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setForm({ ...form, gender: g })}
                  className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border-2 text-xs font-black uppercase transition-all ${
                    form.gender === g
                      ? g === "male"
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : g === "female"
                          ? "border-pink-500 bg-pink-50 text-pink-700"
                          : "border-[var(--brand-ink,#06054e)] bg-[var(--brand-frame,#06054e)]/10 text-[var(--brand-ink,#06054e)]"
                      : "border-slate-200 text-slate-400 hover:border-slate-300"
                  }`}
                >
                  <Users size={13} />
                  {g === "mixed" ? "Mixed" : g === "male" ? "Male" : "Female"}
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-black uppercase text-slate-500 mb-1">
              Competition / Tournament Title <span className="text-red-500">*</span>
              {titleEdited && form.ageGroup && (
                <button type="button" onClick={() => setTitleEdited(false)} className="ml-3 normal-case font-bold text-[var(--brand-ink,#06054e)] underline">Use standard title</button>
              )}
            </label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => { setTitleEdited(true); setForm({ ...form, title: e.target.value }); }}
              placeholder="e.g. 2027 U14 Girls Championships - Townsville"
              className="w-full px-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none"
            />
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-black uppercase text-slate-500 mb-1">
                Tournament Start Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="w-full px-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-black uppercase text-slate-500 mb-1">
                Tournament End Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                min={form.startDate}
                className="w-full px-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none"
              />
            </div>
          </div>

          {/* Nomination close date preview */}
          {nominationClose && (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-sm">
              <CalendarClock size={15} className="text-amber-600 flex-shrink-0" />
              <span className="text-amber-800">
                <strong>Calculated nomination close date:</strong>{" "}
                {formatDate(nominationClose)}{" "}
                <span className="text-amber-600 text-xs">(Friday, 8 weeks before tournament)</span>
              </span>
            </div>
          )}

          {/* Location */}
          <div>
            <label className="block text-xs font-black uppercase text-slate-500 mb-1">
              Location <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="e.g. Hockey World, Gold Coast QLD"
              className="w-full px-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none"
            />
          </div>

          {/* Nomination Fee: set by the association only */}
          {form.hostType === "club" ? (
            <div>
              <label className="block text-xs font-black uppercase text-slate-500 mb-1">Nomination Fee</label>
              <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-600">Representative fees are set by the association and inherited here. Clubs do not set them.</p>
            </div>
          ) : (
          <div>
            <label className="block text-xs font-black uppercase text-slate-500 mb-1">
              Nomination Fee (AUD)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">$</span>
              <input
                type="number"
                min={0}
                step={0.01}
                value={form.nominationFee}
                onChange={(e) => setForm({ ...form, nominationFee: parseFloat(e.target.value) || 0 })}
                placeholder="0.00"
                className="w-full pl-8 pr-4 py-2.5 border-2 border-slate-200 rounded-xl text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none"
              />
            </div>
            <p className="text-xs text-slate-400 mt-1">Enter 0 if there is no nomination fee.</p>
          </div>
          )}

          {/* D2 — Entry rules */}
          <div className="rounded-2xl border-2 border-emerald-100 bg-emerald-50/40 p-4 space-y-4">
            <p className="text-xs font-black uppercase text-emerald-800">
              Team entry rules (D2)
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Controls who can create <strong>team tournament entries</strong>, deadlines, caps, and a default
              team entry fee line item when a club registers.
            </p>
            <div>
              <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                Who may enter
              </label>
              <select
                value={form.entryEligibility}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    entryEligibility: e.target.value as TournamentEntryEligibility,
                  }))
                }
                className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)]"
              >
                <option value="branding_association_clubs">
                  Clubs under branding association
                </option>
                <option value="host_association_clubs">
                  Clubs under host association (association host only)
                </option>
                <option value="host_club_only">Host club only (club host only)</option>
                <option value="explicit_clubs">Explicit club list</option>
              </select>
            </div>
            {form.entryEligibility === "explicit_clubs" && (
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Allowed club ids (comma-separated)
                </label>
                <input
                  type="text"
                  value={form.allowedClubIdsText}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, allowedClubIdsText: e.target.value }))
                  }
                  placeholder="club-id-1, club-id-2"
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-mono"
                />
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Max teams (blank = no cap)
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.maxTeamsInput}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, maxTeamsInput: e.target.value }))
                  }
                  placeholder="e.g. 16"
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Team entry fee (AUD, optional)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.entryFeeDollars || ""}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      entryFeeDollars: parseFloat(e.target.value) || 0,
                    }))
                  }
                  placeholder="0"
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Entries open (from)
                </label>
                <input
                  type="date"
                  value={form.entryOpensAt}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, entryOpensAt: e.target.value }))
                  }
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Entries close
                </label>
                <input
                  type="date"
                  value={form.entryClosesAt}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, entryClosesAt: e.target.value }))
                  }
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                  Withdraw by
                </label>
                <input
                  type="date"
                  value={form.withdrawalDeadline}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, withdrawalDeadline: e.target.value }))
                  }
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-slate-100 p-4 space-y-3">
            <p className="text-xs font-black uppercase text-slate-500">Points system (pool ladders)</p>
            <PointsSystemEditor disabled={rulesLocked} value={form.pointsSystem} onChange={(v) => setForm((f) => ({ ...f, pointsSystem: v }))} />
          </div>
          <div className="rounded-2xl border-2 border-slate-100 p-4 space-y-3">
            <p className="text-xs font-black uppercase text-slate-500">Tie-breaks</p>
            {rulesLocked && <p className="text-[11px] font-bold text-amber-700">The tournament has started, so the points and tie-breaks can no longer be changed.</p>}
            <TieBreakEditor disabled={rulesLocked} order={form.ladderOrder} onOrder={(o) => setForm((f) => ({ ...f, ladderOrder: o }))} stages={form.knockoutTieBreak} onStages={(s) => setForm((f) => ({ ...f, knockoutTieBreak: s }))} />
            <BonusGoalRule checked={form.bonusGoal} onChange={(v) => setForm((f) => ({ ...f, bonusGoal: v }))} />
          </div>

          {/* Forfeits, late withdrawals, nominations and players */}
          <div className="rounded-2xl border-2 border-slate-100 p-4 space-y-3">
            <p className="text-xs font-black uppercase text-slate-500">Nominations, players, withdrawals and forfeits</p>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.social} onChange={(e) => setForm((f) => ({ ...f, social: e.target.checked }))} /> Social tournament: relaxed rules (no nomination chasing, no player-list deadline, no late-withdrawal fine, no forfeits for short squads)</label>
            <div>
              <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Associations taking part</label>
              <div className="mb-2 flex flex-wrap gap-2">
                {parseIds(form.participatingAssociationsText).map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                    {assocOptions.find((o) => o.id === id)?.name ?? id}
                    <button type="button" aria-label={`Remove ${id}`} onClick={() => setForm((f) => ({ ...f, participatingAssociationsText: removeId(f.participatingAssociationsText, id) }))} className="text-slate-500 hover:text-red-600">×</button>
                  </span>
                ))}
                {!form.participatingAssociationsText.trim() && <span className="text-xs font-semibold text-slate-500">None chosen yet.</span>}
              </div>
              <select value="" onChange={(e) => { const v = e.target.value; if (v) setForm((f) => ({ ...f, participatingAssociationsText: addId(f.participatingAssociationsText, v) })); }} className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm">
                <option value="">Add an association…</option>
                {assocOptions.filter((o) => !parseIds(form.participatingAssociationsText).includes(o.id)).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              <p className="mt-1 text-[11px] font-semibold text-slate-500">Every one of these must nominate its teams. They are reminded until they do.</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <label className="text-[10px] font-black uppercase text-slate-500">Teams each association nominates<input type="number" min={0} value={form.minTeamsPerAssociation} onChange={(e) => setForm((f) => ({ ...f, minTeamsPerAssociation: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case" /></label>
              <label className="text-[10px] font-black uppercase text-slate-500">Players known by (days before start)<input type="number" min={0} value={form.playersDueDaysBefore} onChange={(e) => setForm((f) => ({ ...f, playersDueDaysBefore: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case" /></label>
              <label className="text-[10px] font-black uppercase text-slate-500">Late withdrawal: within (days)<input type="number" min={0} value={form.lateWithdrawalDays} onChange={(e) => setForm((f) => ({ ...f, lateWithdrawalDays: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case" /></label>
              <label className="text-[10px] font-black uppercase text-slate-500">Late withdrawal fine ($)<input type="number" min={0} step="0.01" value={form.lateWithdrawalFineDollars} onChange={(e) => setForm((f) => ({ ...f, lateWithdrawalFineDollars: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case" /></label>
              <div className="col-span-2 md:col-span-4 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600">
                <span>Hockey type:</span>
                <button type="button" onClick={() => setForm((f) => ({ ...f, playersRequired: "11", minPlayersToPlay: "7" }))} className="rounded-lg border-2 border-slate-200 px-3 py-1">Field (11 / 7)</button>
                <button type="button" onClick={() => setForm((f) => ({ ...f, playersRequired: "6", minPlayersToPlay: "4" }))} className="rounded-lg border-2 border-slate-200 px-3 py-1">Indoor (6 / 4)</button>
              </div>
              <label className="text-[10px] font-black uppercase text-slate-500">Minimum registered players or forfeit (7 field, 4 indoor)<input type="number" min={1} max={30} value={form.minPlayersToPlay} onChange={(e) => setForm((f) => ({ ...f, minPlayersToPlay: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case" /></label>
              <label className="text-[10px] font-black uppercase text-slate-500">Full squad to take the field (11 field, 6 indoor)<input type="number" min={1} max={30} value={form.playersRequired} onChange={(e) => setForm((f) => ({ ...f, playersRequired: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case" /></label>
              <label className="text-[10px] font-black uppercase text-slate-500">Fines invoiced by (blank = this tournament&apos;s parent)<select value={form.fineIssuerAssociationId} onChange={(e) => setForm((f) => ({ ...f, fineIssuerAssociationId: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case">
                <option value="">This tournament&apos;s parent</option>
                {form.fineIssuerAssociationId && !assocOptions.some((o) => o.id === form.fineIssuerAssociationId) && <option value={form.fineIssuerAssociationId}>{form.fineIssuerAssociationId}</option>}
                {assocOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select></label>
              <label className="text-[10px] font-black uppercase text-slate-500">Goals conceded in a forfeit<input type="number" min={0} max={20} value={form.forfeitGoalsConceded} onChange={(e) => setForm((f) => ({ ...f, forfeitGoalsConceded: e.target.value }))} className="mt-1 w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm normal-case" /></label>
            </div>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.enforceFullComplement} onChange={(e) => setForm((f) => ({ ...f, enforceFullComplement: e.target.checked }))} /> Once the tournament has started, a team below the minimum registered players forfeits its matches</label>
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={form.allowPlayerChanges} onChange={(e) => setForm((f) => ({ ...f, allowPlayerChanges: e.target.checked }))} /> Allow player changes up to the start date, for a reasonable reason, once the list is due</label>
            <p className="text-[11px] font-semibold text-slate-500">A team withdrawn within the late-withdrawal window is fined, and the fine is invoiced to its association. Leave the fine empty for none.</p>
          </div>

          {/* D3 — Draw */}
          {isEdit && (
            <div className="rounded-2xl border-2 border-indigo-100 bg-indigo-50/40 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-black uppercase text-indigo-900 flex items-center gap-2">
                  <GitBranch size={14} />
                  Tournament draw (D3)
                </p>
                <button
                  type="button"
                  onClick={() => void refreshDrawFromServer()}
                  disabled={drawBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase bg-white border-2 border-indigo-200 text-indigo-800 hover:bg-indigo-50 disabled:opacity-50"
                >
                  <RefreshCw size={12} className={drawBusy ? "animate-spin" : ""} />
                  Refresh
                </button>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong>Single-table</strong> draw: snake pools (1–16 pools, including one pool for a
                full round-robin group), single elimination, or pools + first-place cross-overs.{" "}
                <strong>Multi-division</strong>: each division has its own entry list, optional cap,
                independent pool count (e.g. four pools in one division, one pool in another), and
                playoff skeletons (same-place crosses, four-pool QF from top-two, two-pool semis, or
                winner cross-pairs). Rank teams with seeds (import from league ladder or manual); for
                division pools, unseeded entries sort after seeded, then alphabetically by team name.
                Prior-year ladder import can be added later via{" "}
                <code className="text-[11px]">priorYearTournamentId</code> on the draw.
              </p>
              {drawSectionError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2 text-xs font-semibold">
                  <AlertCircle size={14} />
                  {drawSectionError}
                </div>
              )}
              <div className="rounded-xl bg-white/80 border border-indigo-100 px-3 py-2.5 text-xs text-slate-700 space-y-1">
                <p>
                  <span className="font-bold text-slate-500">Structure:</span>{" "}
                  {drawBusy && !drawSnap ? "…" : drawSnap?.structure ?? "legacy_flat"} ·{" "}
                  <span className="font-bold text-slate-500">Format:</span>{" "}
                  {drawBusy && !drawSnap ? "…" : drawSnap?.format ?? "none"}
                </p>
                <p>
                  <span className="font-bold text-slate-500">Top-level pools / KO:</span>{" "}
                  {drawSnap?.pools?.length ?? 0} / {drawSnap?.knockoutMatches?.length ?? 0} ·{" "}
                  <span className="font-bold text-slate-500">Divisions:</span>{" "}
                  {drawSnap?.divisions?.length ?? 0} ·{" "}
                  <span className="font-bold text-slate-500">Seeds:</span>{" "}
                  {drawSnap?.seeds ? Object.keys(drawSnap.seeds).length : 0}
                </p>
              </div>

              <div className="border border-indigo-100 rounded-xl p-3 space-y-3 bg-white/60">
                <p className="text-[10px] font-black uppercase text-indigo-900">
                  Multi-division layout
                </p>
                <p className="text-[11px] text-slate-600">
                  Use <code className="text-[10px]">team_tournament_entries</code> entry ids
                  (comma-separated). Save, then run &quot;Division: ranked snake pools&quot; using the
                  pool count per row.
                </p>
                {divRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 border border-slate-100 rounded-lg p-2 bg-slate-50/80"
                  >
                    <input
                      type="text"
                      value={row.divisionId}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDivRows((rows) =>
                          rows.map((r, i) => (i === idx ? { ...r, divisionId: v } : r)),
                        );
                      }}
                      placeholder="divisionId (e.g. opens)"
                      className="px-2 py-1.5 border rounded-lg text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDivRows((rows) =>
                          rows.map((r, i) => (i === idx ? { ...r, label: v } : r)),
                        );
                      }}
                      placeholder="Label (e.g. Open)"
                      className="px-2 py-1.5 border rounded-lg text-xs"
                    />
                    <input
                      type="text"
                      value={row.maxTeams}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDivRows((rows) =>
                          rows.map((r, i) => (i === idx ? { ...r, maxTeams: v } : r)),
                        );
                      }}
                      placeholder="Max teams (optional)"
                      className="px-2 py-1.5 border rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      max={16}
                      value={row.poolCountGen}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDivRows((rows) =>
                          rows.map((r, i) => (i === idx ? { ...r, poolCountGen: v } : r)),
                        );
                      }}
                      title="Pool count for division snake generator"
                      className="px-2 py-1.5 border rounded-lg text-xs"
                    />
                    <textarea
                      value={row.entryIdsText}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDivRows((rows) =>
                          rows.map((r, i) => (i === idx ? { ...r, entryIdsText: v } : r)),
                        );
                      }}
                      placeholder="entryId, entryId, …"
                      rows={2}
                      className="sm:col-span-2 px-2 py-1.5 border rounded-lg text-xs font-mono w-full"
                    />
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDivRows((rows) => [
                        ...rows,
                        {
                          divisionId: `division-${rows.length + 1}`,
                          label: `Division ${rows.length + 1}`,
                          maxTeams: "",
                          entryIdsText: "",
                          poolCountGen: "2",
                        },
                      ])
                    }
                    className="px-3 py-1.5 rounded-lg text-[10px] font-black uppercase bg-white border border-indigo-200 text-indigo-800"
                  >
                    Add division
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveDivisionsLayout()}
                    disabled={drawBusy || !drawSnap}
                    className="px-3 py-1.5 rounded-lg text-[10px] font-black uppercase bg-indigo-600 text-white disabled:opacity-50"
                  >
                    Save divisions
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Generate layout
                  </label>
                  <select
                    value={genKind}
                    onChange={(e) => setGenKind(e.target.value as DrawGenKind)}
                    className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)]"
                  >
                    <option value="snake_pools">Snake pools (single table)</option>
                    <option value="single_elimination">Single elimination (single table)</option>
                    <option value="pools_then_knockout">Pools + cross-pool winners</option>
                    <option value="division_ranked_snake_pools">
                      Division: ranked snake → pools
                    </option>
                    <option value="division_playoff_skeleton">
                      Division: playoff skeleton
                    </option>
                  </select>
                </div>
                {genKind !== "single_elimination" &&
                  genKind !== "division_ranked_snake_pools" &&
                  genKind !== "division_playoff_skeleton" && (
                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Pool count
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={genPoolCount}
                        onChange={(e) => setGenPoolCount(e.target.value)}
                        className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                      />
                    </div>
                  )}
              </div>
              {genKind === "division_playoff_skeleton" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Division
                    </label>
                    <select
                      value={playoffDivisionId}
                      onChange={(e) => setPlayoffDivisionId(e.target.value)}
                      className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)]"
                    >
                      <option value="">Select…</option>
                      {divRows
                        .filter((r) => r.divisionId.trim())
                        .map((r) => (
                          <option key={r.divisionId} value={r.divisionId.trim()}>
                            {r.label} ({r.divisionId.trim()})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                      Playoff template
                    </label>
                    <select
                      value={playoffTpl}
                      onChange={(e) =>
                        setPlayoffTpl(e.target.value as typeof playoffTpl)
                      }
                      className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)]"
                    >
                      <option value="none">None (clear skeleton)</option>
                      <option value="same_place_parallel">
                        Same place (1v1, 2v2, … across pool pairs)
                      </option>
                      <option value="qf_top_two_four_pools">
                        QF — top 2 × 4 pools (A1vB2, B1vA2, …)
                      </option>
                      <option value="semis_top_two_two_pools">
                        Semis — top 2 × 2 pools (A1vB2, B1vA2)
                      </option>
                      <option value="pool_winners_cross_pairs">
                        Pool winners cross (paired pools)
                      </option>
                    </select>
                  </div>
                  {playoffTpl === "same_place_parallel" && (
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                        Max place (e.g. 4 for places 1–4)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        value={samePlaceMax}
                        onChange={(e) => setSamePlaceMax(e.target.value)}
                        className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                      />
                    </div>
                  )}
                </div>
              )}
              {(genKind === "snake_pools" ||
                genKind === "division_ranked_snake_pools" ||
                genKind === "pools_then_knockout") && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={genRandom}
                    onChange={(e) => setGenRandom(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Randomize team order (ignore seeds)
                </label>
              )}
              <button
                type="button"
                onClick={() => void runDrawGenerate()}
                disabled={drawBusy}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-black uppercase bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                Generate draw
              </button>
              <div className="border-t border-indigo-100 pt-3 space-y-2">
                <p className="text-[10px] font-black uppercase text-slate-500">
                  Import seeds from standings
                </p>
                <input
                  type="text"
                  value={importSeasonCompetitionId}
                  onChange={(e) => setImportSeasonCompetitionId(e.target.value)}
                  placeholder="seasonCompetitionId"
                  className="w-full px-3 py-2 border-2 border-slate-200 rounded-xl text-sm font-mono"
                />
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={importPublishedOnly}
                    onChange={(e) => setImportPublishedOnly(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Published fixtures only (recommended)
                </label>
                <button
                  type="button"
                  onClick={() => void runImportSeeds()}
                  disabled={drawBusy}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-black uppercase bg-white border-2 border-indigo-300 text-indigo-900 hover:bg-indigo-50 disabled:opacity-50"
                >
                  Import seeds
                </button>
              </div>
              <div className="border-t border-indigo-100 pt-3">
                <p className="text-[10px] font-black uppercase text-slate-500 mb-2 flex items-center gap-2">
                  <ListOrdered size={12} />
                  Pool fixtures &amp; results (D4)
                </p>
                <p className="text-[11px] text-slate-600 mb-2">
                  After pools exist on the draw, open the fixtures screen to generate pool
                  round-robins, publish matches, and enter scores.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/admin/tournaments/${encodeURIComponent(tournamentApiId)}/fixtures`}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase bg-white border-2 border-emerald-300 text-emerald-900 hover:bg-emerald-50"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Open fixtures
                  </Link>
                  <Link
                    href={`/admin/competition-awards?tournamentId=${encodeURIComponent(tournamentApiId)}`}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase bg-white border-2 border-amber-300 text-amber-900 hover:bg-amber-50"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Awards
                  </Link>
                </div>
              </div>
            </div>
          )}

          {isEdit && (
            <div className="px-8 py-4 border-t border-slate-100 space-y-4 bg-slate-50/60">
              <p className="text-[10px] font-black uppercase text-slate-500">
                Results &amp; champion
              </p>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.resultApprovalRequired}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, resultApprovalRequired: e.target.checked }))
                  }
                  className="rounded border-slate-300"
                />
                Require result approval (submitted → approved, like league fixtures)
              </label>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Declared champion
                </label>
                <select
                  className="w-full max-w-md px-3 py-2 border-2 border-slate-200 rounded-xl text-sm"
                  value={form.championEntryId}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, championEntryId: e.target.value }))
                  }
                >
                  <option value="">— None —</option>
                  {entryOptions.map((e) => (
                    <option key={e.entryId} value={e.entryId}>
                      {e.teamName || e.entryId}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Uses confirmed team entries for this tournament. Save the tournament after
                  entries exist to pick a winner.
                </p>
              </div>
            </div>
          )}

          {/* Additional info – rich text */}
          <RichTextEditor
            label="Additional Information"
            value={form.additionalInfo ?? ""}
            onChange={(val) => setForm({ ...form, additionalInfo: val })}
            placeholder="Add accommodation details, schedule notes, dress requirements, contact information…"
          />
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-8 py-5 border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-8 py-2.5 bg-[var(--brand-frame,#06054e)] hover:bg-[#0a0870] text-white text-sm font-black uppercase rounded-xl transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            {isEdit ? "Save Changes" : "Create Tournament"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Tournament Card ──────────────────────────────────────────────────────────

function TournamentCard({
  tournament,
  onEdit,
  onDelete,
}: {
  tournament: Tournament;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [showInfo, setShowInfo] = useState(false);
  const status = tournamentStatus(tournament);
  const nomClose = tournament.startDate ? friday8WeeksBefore(tournament.startDate) : null;

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-md transition-shadow">
      {/* Coloured top bar by status */}
      <div
        className={`h-1.5 ${
          status === "active"
            ? "bg-green-400"
            : status === "upcoming"
              ? "bg-blue-400"
              : "bg-slate-200"
        }`}
      />

      <div className="px-6 py-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            {/* Status + age group + gender */}
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${STATUS_STYLES[status]}`}
              >
                {status}
              </span>
              <span className="px-2.5 py-0.5 bg-[var(--brand-frame,#06054e)]/10 text-[var(--brand-ink,#06054e)] rounded-full text-[10px] font-black uppercase">
                {tournament.ageGroup}
              </span>
              {tournament.gender && (
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                  tournament.gender === "male"
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : tournament.gender === "female"
                      ? "bg-pink-50 text-pink-700 border-pink-200"
                      : "bg-slate-50 text-slate-600 border-slate-200"
                }`}>
                  {tournament.gender}
                </span>
              )}
              {tournament.nominationFee != null && tournament.nominationFee > 0 && (
                <span className="flex items-center gap-1 px-2.5 py-0.5 bg-yellow-50 text-yellow-700 border border-yellow-200 rounded-full text-[10px] font-black uppercase">
                  <DollarSign size={9} />
                  {tournament.nominationFee.toFixed(2)} AUD
                </span>
              )}
              {!tournament.hostType && !tournament.hostId ? (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border border-amber-300 bg-amber-50 text-amber-800">
                  Legacy — set host on edit
                </span>
              ) : (
                <span
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border border-slate-200 bg-slate-50 text-slate-600 max-w-[200px] truncate"
                  title={`${tournament.hostType} ${tournament.hostId}`}
                >
                  {tournament.hostType === "club" ? "Club" : "Assoc"} ·{" "}
                  {tournament.hostId}
                </span>
              )}
            </div>

            {/* Title */}
            <h3 className="font-black text-[var(--brand-ink,#06054e)] text-base leading-tight mb-3">
              {tournament.title}
            </h3>

            {/* Meta row */}
            <div className="flex flex-wrap gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <Calendar size={12} className="text-slate-400" />
                {formatDate(tournament.startDate)} – {formatDate(tournament.endDate)}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin size={12} className="text-slate-400" />
                {tournament.location}
              </span>
            </div>

            {/* Nomination close reminder */}
            {nomClose && (
              <div className="mt-3 flex items-center gap-1.5 text-xs">
                <CalendarClock size={12} className="text-amber-500" />
                <span className="text-amber-700 font-semibold">
                  Nominations close:{" "}
                  <strong>{formatDate(nomClose)}</strong>
                  {(() => {
                    const s = getPeriodStatus(
                      new Date().toISOString().split("T")[0],
                      nomClose,
                    );
                    return s === "closed"
                      ? " (closed)"
                      : s === "open"
                        ? " · open now"
                        : "";
                  })()}
                </span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 flex-shrink-0 items-center">
            <Link
              href={`/tournaments/${encodeURIComponent(tournament.tournamentId)}`}
              className="p-2 rounded-xl hover:bg-sky-50 text-slate-400 hover:text-sky-700 transition-colors"
              title="Public bracket & schedule"
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink size={15} />
            </Link>
            <Link
              href={`/admin/tournaments/${encodeURIComponent(tournament._id ?? tournament.tournamentId)}/fixtures`}
              className="p-2 rounded-xl hover:bg-emerald-50 text-slate-400 hover:text-emerald-700 transition-colors"
              title="Fixtures"
              onClick={(e) => e.stopPropagation()}
            >
              <ListOrdered size={15} />
            </Link>
            <Link
              href={`/admin/tournaments/${encodeURIComponent(tournament._id ?? tournament.tournamentId)}/format`}
              className="p-2 rounded-xl hover:bg-indigo-50 text-slate-400 hover:text-indigo-700 transition-colors"
              title="Format planner"
              onClick={(e) => e.stopPropagation()}
            >
              <GitBranch size={15} />
            </Link>
            <Link
              href={`/admin/tournaments/${encodeURIComponent(tournament._id ?? tournament.tournamentId)}/officials`}
              className="p-2 rounded-xl hover:bg-sky-50 text-slate-400 hover:text-sky-700 transition-colors"
              title="Officials"
              onClick={(e) => e.stopPropagation()}
            >
              <Users size={15} />
            </Link>
            <Link
              href={`/admin/competition-awards?tournamentId=${encodeURIComponent(tournament.tournamentId)}`}
              className="p-2 rounded-xl hover:bg-amber-50 text-slate-400 hover:text-amber-700 transition-colors"
              title="Competition awards"
              onClick={(e) => e.stopPropagation()}
            >
              <Award size={15} />
            </Link>
            <button
              onClick={onEdit}
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-[var(--brand-ink,#06054e)] transition-colors"
              title="Edit"
            >
              <Pencil size={15} />
            </button>
            <button
              onClick={onDelete}
              className="p-2 rounded-xl hover:bg-red-50 text-slate-400 hover:text-red-600 transition-colors"
              title="Delete"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {/* Additional info toggle */}
        {tournament.additionalInfo && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <button
              onClick={() => setShowInfo((v) => !v)}
              className="flex items-center gap-2 text-xs font-black uppercase text-slate-400 hover:text-[var(--brand-ink,#06054e)] transition-colors"
            >
              <ChevronDown
                size={14}
                className={`transition-transform ${showInfo ? "rotate-180" : ""}`}
              />
              {showInfo ? "Hide" : "Show"} additional information
            </button>
            {showInfo && (
              <div
                className="mt-3 prose prose-sm max-w-none text-slate-600 bg-slate-50 rounded-2xl p-4"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(tournament.additionalInfo) }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function TournamentsPage() {
  const [season, setSeason] = useState(CURRENT_YEAR);
  const [availableSeasons, setAvailableSeasons] = useState<string[]>([]);
  const [availableAgeGroups, setAvailableAgeGroups] = useState<string[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingTournament, setEditingTournament] = useState<Tournament | null>(null);

  // Load seasons + age groups from rosters
  useEffect(() => {
    fetch(`/api/rosters?year=${season}`)
      .then((r) => r.json())
      .then((data) => {
        setAvailableSeasons(data.seasons ?? []);
        setAvailableAgeGroups(data.ageGroups ?? []);
      })
      .catch(console.error);
  }, [season]);

  // Fetch tournaments
  const fetchTournaments = useCallback(() => {
    setLoading(true);
    fetch(`/api/admin/tournaments?season=${encodeURIComponent(season)}`)
      .then((r) => r.json())
      .then((data) => setTournaments(Array.isArray(data) ? data : []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [season]);

  useEffect(() => {
    fetchTournaments();
  }, [fetchTournaments]);

  async function handleDelete(tournament: Tournament) {
    if (!(await askConfirm(`Delete "${tournament.title}"?`))) return;
    const res = await fetch(
      `/api/admin/tournaments/${tournament._id ?? tournament.tournamentId}`,
      { method: "DELETE" },
    );
    if (res.ok) fetchTournaments();
    else toast.error("Failed to delete tournament");
  }

  // Group by age group for display
  const grouped = availableAgeGroups.map((ag) => ({
    ageGroup: ag,
    tournaments: tournaments.filter((t) => t.ageGroup === ag),
  }));
  const ungroupedAgeGroups = [
    ...new Set(
      tournaments
        .filter((t) => !availableAgeGroups.includes(t.ageGroup))
        .map((t) => t.ageGroup),
    ),
  ];
  if (ungroupedAgeGroups.length > 0) {
    ungroupedAgeGroups.forEach((ag) =>
      grouped.push({
        ageGroup: ag,
        tournaments: tournaments.filter((t) => t.ageGroup === ag),
      }),
    );
  }

  const populatedGroups = grouped.filter((g) => g.tournaments.length > 0);

  return (
    <div className="min-h-screen bg-slate-50 pb-24">
      {/* Page Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black uppercase text-[var(--brand-ink,#06054e)] flex items-center gap-3">
              <Trophy size={22} className="text-yellow-500" />
              Tournaments & Competitions
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Manage representative tournament and competition details
            </p>
          </div>
          <div className="flex items-center gap-3">
            {/* Season picker */}
            <select
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              className="px-3 py-2 bg-slate-100 rounded-xl text-sm font-bold text-[var(--brand-ink,#06054e)] border-0 focus:ring-2 focus:ring-[var(--brand-ink,#06054e)]"
            >
              {(availableSeasons.length > 0 ? availableSeasons : [CURRENT_YEAR]).map(
                (s) => (
                  <option key={s} value={s}>
                    {s} Season
                  </option>
                ),
              )}
            </select>
            <button
              onClick={() => {
                setEditingTournament(null);
                setShowModal(true);
              }}
              className="flex items-center gap-2 px-5 py-2.5 bg-[var(--brand-frame,#06054e)] hover:bg-[#0a0870] text-white text-xs font-black uppercase rounded-xl transition-all shadow-lg shadow-[var(--brand-ink,#06054e)]/20"
            >
              <Plus size={15} />
              Add Tournament
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {loading && (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 text-[var(--brand-ink,#06054e)] animate-spin" />
          </div>
        )}

        {!loading && tournaments.length === 0 && (
          <div className="text-center py-24 bg-white rounded-3xl border border-slate-100 shadow-sm">
            <Trophy size={48} className="mx-auto text-slate-200 mb-5" />
            <p className="font-black uppercase text-slate-300 text-xl mb-2">
              No Tournaments for {season}
            </p>
            <p className="text-slate-400 text-sm mb-8">
              Add a tournament to set nomination close dates automatically.
            </p>
            <button
              onClick={() => {
                setEditingTournament(null);
                setShowModal(true);
              }}
              className="px-8 py-3 bg-[var(--brand-frame,#06054e)] text-white font-black uppercase text-xs rounded-2xl hover:bg-[#0a0870] transition-all"
            >
              <Plus size={14} className="inline mr-2" />
              Add First Tournament
            </button>
          </div>
        )}

        {!loading && populatedGroups.length > 0 && (
          <div className="space-y-8">
            {populatedGroups.map((group) => (
              <div key={group.ageGroup}>
                <h2 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4 flex items-center gap-3">
                  <span className="w-6 h-0.5 bg-slate-200" />
                  {group.ageGroup}
                  <span className="w-6 h-0.5 bg-slate-200" />
                </h2>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {group.tournaments.map((t) => (
                    <TournamentCard
                      key={t.tournamentId}
                      tournament={t}
                      onEdit={() => {
                        setEditingTournament(t);
                        setShowModal(true);
                      }}
                      onDelete={() => handleDelete(t)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Age groups with no tournaments yet */}
        {!loading && availableAgeGroups.length > 0 && (
          <div className="mt-10">
            <h2 className="text-xs font-black uppercase tracking-widest text-slate-400 mb-4">
              Age Groups Without Tournaments
            </h2>
            <div className="flex flex-wrap gap-2">
              {availableAgeGroups
                .filter((ag) => !tournaments.some((t) => t.ageGroup === ag))
                .map((ag) => (
                  <button
                    key={ag}
                    onClick={() => {
                      setEditingTournament(null);
                      setShowModal(true);
                    }}
                    className="flex items-center gap-2 px-4 py-2 bg-white border-2 border-dashed border-slate-200 rounded-2xl text-xs font-black uppercase text-slate-400 hover:border-[var(--brand-ink,#06054e)] hover:text-[var(--brand-ink,#06054e)] transition-all"
                  >
                    <Plus size={12} />
                    {ag}
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <TournamentModal
          key={editingTournament?.tournamentId ?? "new"}
          season={season}
          ageGroups={availableAgeGroups}
          initial={editingTournament}
          onClose={() => {
            setShowModal(false);
            setEditingTournament(null);
          }}
          onSaved={fetchTournaments}
        />
      )}
    </div>
  );
}
