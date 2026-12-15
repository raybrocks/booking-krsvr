"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Copy,
  FileText,
  Layers,
  Loader2,
  Plus,
  RectangleGoggles,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildSessionPlan,
  computeSquadRestMetrics,
  FORMAT_LABELS,
  generateSessionProposals,
  resolveDynamicPlayoffsInPlan,
  SESSION_PLANNER_DEFAULTS,
  type MatchScheduleDraft,
  type MatchScheduleEntry,
  type PlanningPriority,
  type PlayoffMatchResolution,
  type ScheduledBreakInput,
  type SessionPlanResult,
  type SessionProposalCard,
  type SourceDiffResult,
  type SourceSnapshot,
  type TacticalArenaCatalog,
  type TournamentFormat,
  type ValidationIssue,
} from "@/lib/session-planner";
import {
  buildTacticalArenaExportResult,
  changeSquadCount,
  createDefaultPlayerTeams,
  getDefaultSquadName,
  normalizePlayerTeams,
  type PlayerTeamsConfig,
} from "@/lib/tactical-arena";

export type SessionPlanStatus = "draft" | "ready" | "archived";

export interface ClientSessionPlanConfig {
  format: TournamentFormat;
  squadCount?: number;
  matchDurationMinutes?: number;
  briefingMinutes?: number;
  closingBufferMinutes?: number;
  sameHeadsetTransitionMinutes?: number;
  swapHeadsetTransitionMinutes?: number;
  targetRoundsPerSquad?: number;
  duelMatchCount?: number;
  groupCount?: number;
  includeThirdPlace?: boolean;
  minPlayTimeMinutes?: number;
  hardMinPlayTimeMinutes?: number;
  allowMinPlayTimeDeviation?: boolean;
  planningPriority?: PlanningPriority;
  allowOptionalBonuses?: boolean;
  preferredMapId?: string;
  secondSeriesMapId?: string;
  preferredGameModeId?: string;
  breaks?: ScheduledBreakInput[];
}

export interface ClientGetSessionPlanResponse {
  booking: {
    id: string;
    date: string;
    time: string;
    duration: number;
    players: number;
    playerNames: string[];
    playerTeams: PlayerTeamsConfig | null;
    experienceId: string;
    experienceName: string;
  };
  isHistorical: boolean;
  disabledHeadsets: string[];
  catalog: TacticalArenaCatalog;
  sourceSnapshot: SourceSnapshot;
  sourceFingerprint: string;
  proposals: SessionProposalCard[];
  sessionPlan: {
    id: string;
    version: number;
    status: SessionPlanStatus;
    schemaVersion: number;
    sourceFingerprint: string;
    createdByEmail: string | null;
    updatedByEmail: string | null;
    createdAt: string;
    updatedAt: string;
    isStale: boolean;
    sourceDiff: SourceDiffResult;
    config: ClientSessionPlanConfig;
    planData: SessionPlanResult;
  } | null;
}

interface SessionPlannerModalProps {
  bookingId: string | null;
  bookingTitle?: string;
  customerLabel?: string;
  isOpen: boolean;
  onClose: () => void;
  onPlanChanged: () => void;
  onOpenCatalogSettings?: () => void;
}

type ModalTab = "proposals" | "schedule" | "players";

const PRIORITY_OPTIONS: Array<{
  id: PlanningPriority;
  title: string;
  description: string;
}> = [
  {
    id: "balanced",
    title: "Balansert",
    description: "God kombinasjon av spilletid, rettferdighet, hvile og headsetlogistikk. Standardvalg.",
  },
  {
    id: "max_playtime",
    title: "Mest mulig spilletid",
    description: "Prioriter høy individuell spilletid innenfor tilgjengelig tid.",
  },
  {
    id: "tournament_experience",
    title: "Turneringsopplevelse",
    description: "Prioriter gode konkurranseformater, alle-mot-alle, puljespill og finaler.",
  },
  {
    id: "social_simple",
    title: "Sosialt arrangement",
    description: "Prioriter et romslig program og enkel logistikk, med tid til mat, bar og mingling.",
  },
];

function toMatchDraft(m: MatchScheduleEntry): MatchScheduleDraft {
  return {
    id: m.id,
    order: m.order,
    stage: m.stage,
    groupId: m.groupId,
    title: m.title,
    home: m.home,
    away: m.away,
    durationMinutes: m.durationMinutes,
    mapId: m.mapId,
    mapName: m.mapName,
    gameModeId: m.gameModeId,
    gameModeName: m.gameModeName,
    gameModeCategory: m.gameModeCategory,
    dependsOnMatchIds: [...m.dependsOnMatchIds],
    isMandatory: m.isMandatory,
    homeActivePlayerIds: m.homeActivePlayerIds ? [...m.homeActivePlayerIds] : undefined,
    awayActivePlayerIds: m.awayActivePlayerIds ? [...m.awayActivePlayerIds] : undefined,
  };
}

function defaultBriefingForDuration(durationMinutes: number): number {
  return durationMinutes <= 95
    ? SESSION_PLANNER_DEFAULTS.BRIEFING_90_MINUTES
    : SESSION_PLANNER_DEFAULTS.BRIEFING_LONG_MINUTES;
}

export default function SessionPlannerModal({
  bookingId,
  bookingTitle,
  customerLabel,
  isOpen,
  onClose,
  onPlanChanged,
  onOpenCatalogSettings,
}: SessionPlannerModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const [loading, setLoading] = useState(false);
  const [savingMode, setSavingMode] = useState<null | "draft" | "ready" | "delete" | "archive">(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictBanner, setConflictBanner] = useState<{ code: string; message: string } | null>(null);
  const [serverSaveError, setServerSaveError] = useState<string | null>(null);

  const [data, setData] = useState<ClientGetSessionPlanResponse | null>(null);
  const [activeTab, setActiveTab] = useState<ModalTab>("proposals");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Editable config state
  const [config, setConfig] = useState<ClientSessionPlanConfig>({
    format: "reduced_round_robin",
    planningPriority: "balanced",
    matchDurationMinutes: SESSION_PLANNER_DEFAULTS.MATCH_DURATION_MINUTES,
    briefingMinutes: SESSION_PLANNER_DEFAULTS.BRIEFING_90_MINUTES,
    closingBufferMinutes: SESSION_PLANNER_DEFAULTS.CLOSING_BUFFER_MINUTES,
    sameHeadsetTransitionMinutes: SESSION_PLANNER_DEFAULTS.TRANSITION_SAME_HEADSETS_MINUTES,
    swapHeadsetTransitionMinutes: SESSION_PLANNER_DEFAULTS.TRANSITION_SWAP_HEADSETS_MINUTES,
    minPlayTimeMinutes: SESSION_PLANNER_DEFAULTS.MIN_PLAY_TIME_DEFAULT_MINUTES,
    breaks: [],
  });

  // Squad count selector for proposal exploration: "auto" lets engine explore optimal counts
  const [proposalSquadMode, setProposalSquadMode] = useState<"auto" | number>("auto");

  // Edited matches & dynamic playoff resolutions
  const [customMatches, setCustomMatches] = useState<MatchScheduleDraft[] | null>(null);
  const [playoffResolutions, setPlayoffResolutions] = useState<Record<string, PlayoffMatchResolution>>({});
  const [expandedMatchRosterId, setExpandedMatchRosterId] = useState<string | null>(null);

  // Explicit squad sync toggle & customer-roster overwrite confirmation
  const [syncSquadCountOnSave, setSyncSquadCountOnSave] = useState<boolean>(false);
  const [confirmCustomerOverwrite, setConfirmCustomerOverwrite] = useState<boolean>(false);

  // Break creator draft
  const [newBreakTitle, setNewBreakTitle] = useState("Pizzapause");
  const [newBreakMinutes, setNewBreakMinutes] = useState(25);
  const [newBreakAfterOrder, setNewBreakAfterOrder] = useState<number>(0);
  const [newBreakAllowsPrep, setNewBreakAllowsPrep] = useState(true);

  // Inline delete confirm
  const [confirmDeletePlan, setConfirmDeletePlan] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [savedStateKey, setSavedStateKey] = useState<string>("");
  const [mobileKpiExpanded, setMobileKpiExpanded] = useState(false);

  const loadPlan = useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    setLoadError(null);
    setConflictBanner(null);
    setServerSaveError(null);
    setConfirmDeletePlan(false);

    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/session-plan?t=${Date.now()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Kunne ikke laste Session Planner.");
      }

      const payload = json as ClientGetSessionPlanResponse;
      setData(payload);

      const defaultBriefing = defaultBriefingForDuration(payload.booking.duration);
      const activeDefaultMap =
        payload.catalog.maps.find((m) => m.isActive && m.isDefault) ||
        payload.catalog.maps.find((m) => m.isActive);

      if (payload.sessionPlan) {
        const sp = payload.sessionPlan;
        const cfg = sp.config || { format: "reduced_round_robin" };
        const initialCfg: ClientSessionPlanConfig = {
          format: cfg.format,
          squadCount: cfg.squadCount ?? sp.planData.metrics.squadCount,
          matchDurationMinutes:
            cfg.matchDurationMinutes ?? sp.planData.timing.matchDurationMinutes,
          briefingMinutes: cfg.briefingMinutes ?? sp.planData.timing.briefingMinutes,
          closingBufferMinutes:
            cfg.closingBufferMinutes ?? sp.planData.timing.closingBufferMinutes,
          sameHeadsetTransitionMinutes:
            cfg.sameHeadsetTransitionMinutes ??
            sp.planData.timing.sameHeadsetTransitionMinutes,
          swapHeadsetTransitionMinutes:
            cfg.swapHeadsetTransitionMinutes ??
            sp.planData.timing.swapHeadsetTransitionMinutes,
          targetRoundsPerSquad: cfg.targetRoundsPerSquad,
          duelMatchCount: cfg.duelMatchCount,
          groupCount: cfg.groupCount,
          includeThirdPlace: cfg.includeThirdPlace,
          minPlayTimeMinutes:
            cfg.minPlayTimeMinutes ?? SESSION_PLANNER_DEFAULTS.MIN_PLAY_TIME_DEFAULT_MINUTES,
          hardMinPlayTimeMinutes: cfg.hardMinPlayTimeMinutes,
          allowMinPlayTimeDeviation: cfg.allowMinPlayTimeDeviation,
          planningPriority: cfg.planningPriority ?? "balanced",
          allowOptionalBonuses: cfg.allowOptionalBonuses,
          preferredMapId: cfg.preferredMapId ?? activeDefaultMap?.id,
          secondSeriesMapId: cfg.secondSeriesMapId,
          preferredGameModeId: cfg.preferredGameModeId ?? "mode_tdm",
          breaks: cfg.breaks || sp.planData.breaks?.map((b) => ({
            id: b.id,
            title: b.title,
            afterMatchOrder: b.afterMatchOrder,
            durationMinutes: b.durationMinutes,
            allowsHeadsetPrep: b.allowsHeadsetPrep,
          })) || [],
        };
        const initialMatches =
          Array.isArray(sp.planData.matches) && sp.planData.matches.length > 0
            ? sp.planData.matches.map(toMatchDraft)
            : null;
        setConfig(initialCfg);
        setProposalSquadMode(cfg.squadCount ?? sp.planData.metrics.squadCount);
        setCustomMatches(initialMatches);
        setPlayoffResolutions({});
        setSavedStateKey(
          JSON.stringify({ config: initialCfg, customMatches: initialMatches, playoffResolutions: {} })
        );
        setActiveTab(sp.isStale ? "proposals" : "schedule");
      } else {
        const rec = payload.proposals[0];
        const initialCfg: ClientSessionPlanConfig = {
          format: rec?.format ?? "reduced_round_robin",
          squadCount: rec?.squadCount ?? payload.booking.playerTeams?.squadCount ?? 2,
          matchDurationMinutes:
            rec?.matchDurationMinutes ?? SESSION_PLANNER_DEFAULTS.MATCH_DURATION_MINUTES,
          briefingMinutes: defaultBriefing,
          closingBufferMinutes: SESSION_PLANNER_DEFAULTS.CLOSING_BUFFER_MINUTES,
          sameHeadsetTransitionMinutes:
            SESSION_PLANNER_DEFAULTS.TRANSITION_SAME_HEADSETS_MINUTES,
          swapHeadsetTransitionMinutes:
            SESSION_PLANNER_DEFAULTS.TRANSITION_SWAP_HEADSETS_MINUTES,
          minPlayTimeMinutes: SESSION_PLANNER_DEFAULTS.MIN_PLAY_TIME_DEFAULT_MINUTES,
          planningPriority: "balanced",
          preferredMapId: activeDefaultMap?.id,
          preferredGameModeId: "mode_tdm",
          breaks: [],
        };
        setConfig(initialCfg);
        setProposalSquadMode("auto");
        setCustomMatches(null);
        setPlayoffResolutions({});
        setSavedStateKey(
          JSON.stringify({ config: initialCfg, customMatches: null, playoffResolutions: {} })
        );
        setActiveTab("proposals");
      }

      setSyncSquadCountOnSave(false);
      setConfirmCustomerOverwrite(false);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Nettverksfeil ved innlasting.");
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    if (isOpen && bookingId) {
      loadPlan();
    }
  }, [isOpen, bookingId, loadPlan]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const effectivePlayers = useMemo(() => {
    if (!data) return 0;
    return Math.max(data.booking.players || 0, data.booking.playerNames?.length || 0);
  }, [data]);

  const bookingTeams = useMemo(() => {
    if (!data) return null;
    return normalizePlayerTeams(data.booking.playerTeams, effectivePlayers);
  }, [data, effectivePlayers]);

  const validPlayerNamesCount = useMemo(() => {
    if (!data) return 0;
    return (data.booking.playerNames || []).filter((n) => n && n.trim().length > 0).length;
  }, [data]);

  const hasCustomerRosterData = useMemo(() => {
    if (!data) return false;
    return validPlayerNamesCount > 0 || Boolean(bookingTeams?.readyForRoster);
  }, [data, validPlayerNamesCount, bookingTeams]);

  // Live proposals recalculated locally whenever priority, duration, breaks or advanced options change
  const liveProposals = useMemo<SessionProposalCard[]>(() => {
    if (!data || effectivePlayers < 2) return [];
    const baseTeams = bookingTeams ?? createDefaultPlayerTeams(effectivePlayers, 2);
    const forcedTeams =
      proposalSquadMode !== "auto"
        ? changeSquadCount(baseTeams, proposalSquadMode, effectivePlayers, { rebalance: true })
        : baseTeams;

    const generated = generateSessionProposals({
      playerNames: data.booking.playerNames || [],
      playerCount: effectivePlayers,
      playerTeams: forcedTeams,
      disabledHeadsets: data.disabledHeadsets,
      bookingDurationMinutes: data.booking.duration,
      bookingStartTime: data.booking.time,
      bookingDate: data.booking.date,
      briefingMinutes: config.briefingMinutes,
      closingBufferMinutes: config.closingBufferMinutes,
      minPlayTimeMinutes: config.minPlayTimeMinutes,
      hardMinPlayTimeMinutes: config.hardMinPlayTimeMinutes,
      allowMinPlayTimeDeviation: config.allowMinPlayTimeDeviation,
      planningPriority: config.planningPriority ?? "balanced",
      preferredMatchDurationMinutes: config.matchDurationMinutes,
      breaks: config.breaks,
      catalog: data.catalog,
      preferredMapId: config.preferredMapId,
      preferredGameModeId: config.preferredGameModeId,
      maxProposals: 6,
    });

    if (proposalSquadMode !== "auto") {
      const exactMatches = generated.filter((p) => p.squadCount === proposalSquadMode);
      if (exactMatches.length > 0) {
        return exactMatches.slice(0, 4);
      }
    }
    return generated.slice(0, 4);
  }, [data, effectivePlayers, bookingTeams, proposalSquadMode, config]);

  // Live active SessionPlanResult computed locally in <10 ms
  const activePlan = useMemo<SessionPlanResult | null>(() => {
    if (!data || effectivePlayers < 2) return null;
    const targetSquads = config.squadCount ?? bookingTeams?.squadCount ?? 2;
    const baseTeams = bookingTeams ?? createDefaultPlayerTeams(effectivePlayers, targetSquads);
    const teamsForPlan =
      baseTeams.squadCount !== targetSquads
        ? changeSquadCount(baseTeams, targetSquads, effectivePlayers, { rebalance: true })
        : baseTeams;

    let built = buildSessionPlan({
      playerNames: data.booking.playerNames || [],
      playerCount: effectivePlayers,
      playerTeams: teamsForPlan,
      disabledHeadsets: data.disabledHeadsets,
      bookingDurationMinutes: data.booking.duration,
      bookingStartTime: data.booking.time,
      bookingDate: data.booking.date,
      isPastOrHistoricalPlan: data.isHistorical,
      format: config.format,
      matchDurationMinutes: config.matchDurationMinutes,
      briefingMinutes: config.briefingMinutes,
      closingBufferMinutes: config.closingBufferMinutes,
      sameHeadsetTransitionMinutes: config.sameHeadsetTransitionMinutes,
      swapHeadsetTransitionMinutes: config.swapHeadsetTransitionMinutes,
      targetRoundsPerSquad: config.targetRoundsPerSquad,
      duelMatchCount: config.duelMatchCount,
      groupCount: config.groupCount,
      includeThirdPlace: config.includeThirdPlace,
      minPlayTimeMinutes: config.minPlayTimeMinutes,
      hardMinPlayTimeMinutes: config.hardMinPlayTimeMinutes,
      allowMinPlayTimeDeviation: config.allowMinPlayTimeDeviation,
      planningPriority: config.planningPriority ?? "balanced",
      allowOptionalBonuses: config.allowOptionalBonuses,
      breaks: config.breaks,
      catalog: data.catalog,
      preferredMapId: config.preferredMapId,
      secondSeriesMapId: config.secondSeriesMapId,
      preferredGameModeId: config.preferredGameModeId,
      customMatches: customMatches && customMatches.length > 0 ? customMatches : undefined,
    });

    if (Object.keys(playoffResolutions).length > 0) {
      built = resolveDynamicPlayoffsInPlan(built, playoffResolutions, {
        disabledHeadsets: data.disabledHeadsets,
        catalog: data.catalog,
      });
    }

    return built;
  }, [data, effectivePlayers, bookingTeams, config, customMatches, playoffResolutions]);

  const restMetrics = useMemo(
    () => (activePlan ? computeSquadRestMetrics(activePlan) : null),
    [activePlan]
  );

  const activeMaps = useMemo(
    () =>
      (data?.catalog.maps || [])
        .filter((m) => m.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [data]
  );

  const activeModes = useMemo(
    () =>
      (data?.catalog.gameModes || [])
        .filter((gm) => gm.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [data]
  );

  const bookingSquadCount = bookingTeams?.squadCount ?? 2;
  const planSquadCount = activePlan?.metrics.squadCount ?? config.squadCount ?? 2;
  const squadCountDiffersFromBooking =
    Boolean(data) && planSquadCount !== bookingSquadCount;
  const requiresOverwriteConfirmation =
    squadCountDiffersFromBooking && hasCustomerRosterData;

  const ensureEditableDrafts = (): MatchScheduleDraft[] => {
    if (customMatches && customMatches.length > 0) {
      return customMatches.map((m, idx) => ({ ...m, order: idx + 1 }));
    }
    if (activePlan) {
      return activePlan.matches.map((m, idx) => ({ ...toMatchDraft(m), order: idx + 1 }));
    }
    return [];
  };

  const handleSelectProposal = (proposal: SessionProposalCard) => {
    setServerSaveError(null);
    setConflictBanner(null);
    setCustomMatches(null);
    setPlayoffResolutions({});
    setConfig((prev) => ({
      ...prev,
      format: proposal.format,
      squadCount: proposal.squadCount,
      matchDurationMinutes: proposal.matchDurationMinutes,
      groupCount:
        proposal.format === "group_stage" || proposal.format === "group_stage_finals"
          ? Math.max(2, new Set(proposal.plan.matches.map((m) => m.groupId).filter(Boolean)).size || 2)
          : prev.groupCount,
      targetRoundsPerSquad:
        proposal.format === "reduced_round_robin"
          ? Math.max(1, Math.round((proposal.matchCount * 2) / proposal.squadCount))
          : undefined,
    }));
    if (!hasCustomerRosterData && proposal.squadCount !== bookingSquadCount) {
      setSyncSquadCountOnSave(true);
    }
    setActiveTab("schedule");
    toast.success(`Valgte ${proposal.formatLabel} (${proposal.squadCount} lag)`);
  };

  const handleUpdateMatch = (
    matchId: string,
    updater: (m: MatchScheduleDraft) => MatchScheduleDraft
  ) => {
    const list = ensureEditableDrafts();
    setCustomMatches(list.map((m) => (m.id === matchId ? updater(m) : m)));
  };

  const handleMoveMatch = (matchId: string, dir: -1 | 1) => {
    const list = ensureEditableDrafts();
    const idx = list.findIndex((m) => m.id === matchId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    setCustomMatches(list.map((m, i) => ({ ...m, order: i + 1 })));
  };

  const handleDeleteMatch = (matchId: string) => {
    const list = ensureEditableDrafts().filter((m) => m.id !== matchId);
    setCustomMatches(list.map((m, i) => ({ ...m, order: i + 1 })));
  };

  const handleAddMatch = () => {
    if (!activePlan || !data) return;
    const list = ensureEditableDrafts();
    const nextOrder = list.length + 1;
    const sqCount = activePlan.squads.length;
    const homeSq = (nextOrder - 1) % Math.max(1, sqCount);
    const awaySq = (homeSq + 1) % Math.max(1, sqCount);
    const defaultMap = activeMaps.find((m) => m.isDefault) || activeMaps[0];
    const modePool = defaultMap
      ? activeModes.filter((gm) => defaultMap.supportedModeIds.includes(gm.id))
      : activeModes;
    const defaultMode =
      modePool.find((gm) => gm.id === (config.preferredGameModeId || "mode_tdm")) ||
      modePool.find((gm) => gm.category === "competitive") ||
      modePool[0];

    const homeLabel = activePlan.squads[homeSq]?.name || getDefaultSquadName(homeSq);
    const awayLabel = activePlan.squads[awaySq]?.name || getDefaultSquadName(awaySq);

    const added: MatchScheduleDraft = {
      id: `custom_match_${Date.now()}_${nextOrder}`,
      order: nextOrder,
      stage: "regular",
      title: `Kamp ${nextOrder}: ${homeLabel} vs ${awayLabel}`,
      home: { kind: "squad", squadIndex: homeSq, label: homeLabel },
      away: { kind: "squad", squadIndex: awaySq, label: awayLabel },
      durationMinutes: config.matchDurationMinutes ?? SESSION_PLANNER_DEFAULTS.MATCH_DURATION_MINUTES,
      mapId: defaultMap?.id,
      mapName: defaultMap?.name,
      gameModeId: defaultMode?.id,
      gameModeName: defaultMode?.name,
      gameModeCategory: defaultMode?.category,
      dependsOnMatchIds: [],
      isMandatory: true,
    };

    setCustomMatches([...list, added]);
  };

  const handleTogglePlayerActiveInMatch = (
    match: MatchScheduleEntry,
    side: "home" | "away",
    playerId: string
  ) => {
    const squadIndex = side === "home" ? match.home.squadIndex : match.away.squadIndex;
    if (typeof squadIndex !== "number" || !activePlan) return;
    const squad = activePlan.squads.find((s) => s.squadIndex === squadIndex);
    if (!squad) return;

    const currentActive =
      side === "home"
        ? match.homeActivePlayerIds || []
        : match.awayActivePlayerIds || [];
    const maxPerSide = Math.min(
      SESSION_PLANNER_DEFAULTS.MAX_PLAYERS_PER_TEAM_IN_MATCH,
      Math.max(1, Math.floor(activePlan.metrics.activeHeadsetCount / 2) + 1)
    );

    let nextActive: string[];
    if (currentActive.includes(playerId)) {
      if (currentActive.length <= 1) {
        toast.error("Minst én spiller må være aktiv på laget i kampen.");
        return;
      }
      nextActive = currentActive.filter((id) => id !== playerId);
    } else {
      if (currentActive.length >= maxPerSide) {
        toast.error(`Maks ${maxPerSide} aktive spillere per lag i én kamp.`);
        return;
      }
      nextActive = [...currentActive, playerId];
    }

    handleUpdateMatch(match.id, (draft) => ({
      ...draft,
      ...(side === "home"
        ? { homeActivePlayerIds: nextActive }
        : { awayActivePlayerIds: nextActive }),
    }));
  };

  const handleAddBreak = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newBreakTitle.trim() || "Pause";
    const mins = Math.max(5, Math.min(180, Number(newBreakMinutes) || 15));
    const afterOrder = Math.max(0, Number(newBreakAfterOrder) || 0);
    const created: ScheduledBreakInput = {
      id: `brk_${Date.now()}`,
      title,
      durationMinutes: mins,
      afterMatchOrder: afterOrder,
      allowsHeadsetPrep: newBreakAllowsPrep,
    };
    setConfig((prev) => ({
      ...prev,
      breaks: [...(prev.breaks || []), created],
    }));
    setNewBreakTitle("Pause");
  };

  const handleRemoveBreak = (breakId: string) => {
    setConfig((prev) => ({
      ...prev,
      breaks: (prev.breaks || []).filter((b) => b.id !== breakId),
    }));
  };

  const handleSave = async (targetStatus: "draft" | "ready") => {
    if (!data || !bookingId || !activePlan) return;
    setServerSaveError(null);
    setConflictBanner(null);

    if (
      syncSquadCountOnSave &&
      requiresOverwriteConfirmation &&
      !confirmCustomerOverwrite
    ) {
      toast.error("Bekreft at du vil oppdatere lagantallet på kundens eksisterende laginndeling.");
      return;
    }

    if (targetStatus === "ready" && activePlan.hasErrors) {
      toast.error("Rett valideringsfeil eller godkjenn avvik før planen markeres klar.");
      return;
    }

    setSavingMode(targetStatus);
    try {
      const shouldSyncSquads =
        syncSquadCountOnSave &&
        squadCountDiffersFromBooking &&
        (!requiresOverwriteConfirmation || confirmCustomerOverwrite);

      const res = await fetch(`/api/admin/bookings/${bookingId}/session-plan`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: data.sessionPlan?.version ?? null,
          status: targetStatus,
          clientSourceFingerprint: data.sourceFingerprint,
          clientCatalogVersion: data.catalog.version,
          applySquadCountToBooking: shouldSyncSquads,
          config: {
            ...config,
            squadCount: activePlan.metrics.squadCount,
          },
          customMatches: customMatches ?? undefined,
          playoffResolutions:
            Object.keys(playoffResolutions).length > 0 ? playoffResolutions : undefined,
        }),
      });

      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConflictBanner({
          code: json.code || "CONFLICT",
          message:
            json.error ||
            "Endringer ble gjort av en annen ansatt eller på bookingen mens du redigerte.",
        });
        toast.error(json.error || "Konflikt oppdaget ved lagring");
        return;
      }

      if (!res.ok) {
        const msg = json.error || "Kunne ikke lagre Session Plan.";
        setServerSaveError(msg);
        toast.error(msg);
        return;
      }

      toast.success(
        targetStatus === "ready"
          ? `Øktplan lagret og merket klar (v${json.version})`
          : `Utkast lagret (v${json.version})`
      );
      await loadPlan();
      onPlanChanged();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Nettverksfeil ved lagring.";
      setServerSaveError(msg);
      toast.error(msg);
    } finally {
      setSavingMode(null);
    }
  };

  const handleDeleteOrArchive = async (archive: boolean) => {
    if (!bookingId || !data?.sessionPlan) return;
    setSavingMode(archive ? "archive" : "delete");
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/session-plan`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: data.sessionPlan.version,
          archive,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConflictBanner({
          code: json.code || "VERSION_CONFLICT",
          message: json.error || "Planen ble endret før sletting/arkivering.",
        });
        toast.error(json.error || "Konflikt oppdaget");
        return;
      }
      if (!res.ok) {
        throw new Error(json.error || "Kunne ikke slette øktplan.");
      }
      toast.success(archive ? "Øktplan arkivert" : "Øktplan slettet");
      setConfirmDeletePlan(false);
      await loadPlan();
      onPlanChanged();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Feil ved sletting.");
    } finally {
      setSavingMode(null);
    }
  };

  const isBookingPlanStale = Boolean(data?.sessionPlan?.isStale);
  const currentStateKey = useMemo(
    () => JSON.stringify({ config, customMatches, playoffResolutions }),
    [config, customMatches, playoffResolutions]
  );
  const hasUnsavedChanges = savedStateKey !== "" && currentStateKey !== savedStateKey;
  const savedPlanVersion = data?.sessionPlan?.version ?? null;
  const canExportSavedPdf = Boolean(
    data?.sessionPlan &&
      data.sessionPlan.status !== "archived" &&
      !hasUnsavedChanges &&
      (!isBookingPlanStale || data.isHistorical) &&
      !data.sessionPlan.planData?.hasErrors
  );
  const canCopySavedJson = Boolean(
    data?.sessionPlan &&
      data.sessionPlan.status !== "archived" &&
      !hasUnsavedChanges &&
      (!isBookingPlanStale || data.isHistorical) &&
      !activePlan?.hasErrors
  );

  const handleCopyJsonFromPlanner = async () => {
    if (!data || !activePlan) return;
    if (!canCopySavedJson) {
      toast.error(
        hasUnsavedChanges || !data.sessionPlan
          ? "Lagre øktplanen før XRcade JSON kan kopieres."
          : "Revalider og lagre øktplanen før XRcade JSON kan kopieres."
      );
      return;
    }
    if (activePlan.hasErrors) {
      toast.error("Rett valideringsfeil i øktplanen før XRcade JSON kan kopieres.");
      return;
    }

    const result = buildTacticalArenaExportResult(
      data.booking.playerNames || [],
      data.booking.playerTeams,
      data.disabledHeadsets,
      {
        sessionPlan: {
          isStale: false,
          hasErrors: activePlan.hasErrors,
          warnings: activePlan.warnings,
          players: activePlan.playerSummaries.map((ps) => ({
            playerId: ps.playerId,
            playerIndex: ps.playerIndex,
            displayName: ps.displayName,
            squadIndex: ps.squadIndex,
            squad: ps.squadName,
            fixedHeadset: ps.fixedHeadset,
            isRotating: ps.isRotating,
          })),
        },
      }
    );

    if (result.blocked || result.players.length === 0) {
      toast.error(result.warnings[0] || "Kan ikke eksportere tom eller ugyldig øktplan.");
      return;
    }

    try {
      await navigator.clipboard.writeText(JSON.stringify(result.players, null, 2));
      setCopiedJson(true);
      const fixedCnt = result.players.filter((p) => Boolean(p.preferredHeadset)).length;
      const rotCnt = result.players.length - fixedCnt;
      toast.success(
        `Kopierte ${result.players.length} spillere (${fixedCnt} faste, ${rotCnt} rullerer)`
      );
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      toast.error("Kunne ikke kopiere JSON til utklippstavlen.");
    }
  };

  const bookingEndClock = useMemo(() => {
    if (!data?.booking.time) return undefined;
    const match = /^(\d{1,2}):(\d{2})$/.exec(data.booking.time.trim());
    if (!match) return undefined;
    const total = Number(match[1]) * 60 + Number(match[2]) + data.booking.duration;
    const wrapped = ((total % 1440) + 1440) % 1440;
    return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
  }, [data]);

  return (
    <AnimatePresence>
      {isOpen && bookingId && (
        <div className="fixed inset-0 z-[60] flex items-end md:items-center justify-center md:p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          {/* Modal Sheet */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Session Planner"
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.99 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.99 }}
            transition={{ duration: 0.2 }}
            className="relative z-10 w-full max-w-[1080px] h-[94dvh] md:h-[90vh] bg-[#0f0f12] border border-white/10 rounded-t-3xl md:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="apple-chrome px-4 sm:px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="apple-display text-lg sm:text-xl font-semibold text-white truncate">
                    Session Planner
                  </h2>
                  {data?.sessionPlan ? (
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                        isBookingPlanStale
                          ? "bg-amber-500/15 text-amber-300"
                          : data.sessionPlan.status === "ready"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : data.sessionPlan.status === "archived"
                              ? "bg-white/[0.08] text-zinc-400"
                              : "bg-white/[0.1] text-zinc-200"
                      }`}
                    >
                      {isBookingPlanStale
                        ? `Utdatert · v${data.sessionPlan.version}`
                        : data.sessionPlan.status === "ready"
                          ? `Plan klar · v${data.sessionPlan.version}`
                          : data.sessionPlan.status === "archived"
                            ? `Arkivert · v${data.sessionPlan.version}`
                            : `Utkast · v${data.sessionPlan.version}`}
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white/[0.07] text-zinc-300">
                      Ny øktplan
                    </span>
                  )}

                  {data && (
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                        bookingTeams?.readyForRoster
                          ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                          : "bg-white/[0.05] text-zinc-400 border border-white/[0.08]"
                      }`}
                    >
                      Kundeliste:{" "}
                      {validPlayerNamesCount > 0
                        ? `${validPlayerNamesCount}/${effectivePlayers} navn`
                        : bookingTeams?.readyForRoster
                          ? `Klar · ${bookingSquadCount} lag`
                          : "Ikke fylt ut"}
                    </span>
                  )}
                </div>

                <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-zinc-200 font-medium">
                    {bookingTitle || data?.booking.experienceName || "Arrangement"}
                  </span>
                  {customerLabel && <span>· {customerLabel}</span>}
                  {data && (
                    <>
                      <span>
                        · {data.booking.date} kl. {data.booking.time}
                        {bookingEndClock ? `–${bookingEndClock}` : ""} ({data.booking.duration} min)
                      </span>
                      <span>· {effectivePlayers} spillere</span>
                      <span>
                        · {10 - data.disabledHeadsets.length}/10 headset aktive
                        {data.disabledHeadsets.length > 0
                          ? ` (${data.disabledHeadsets.join(", ")} ute)`
                          : ""}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {onOpenCatalogSettings && (
                  <button
                    type="button"
                    onClick={onOpenCatalogSettings}
                    title="Rediger maps og game modes"
                    className="apple-press hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Katalog</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Lukk Session Planner"
                  className="apple-press p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-zinc-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3">
                  <Loader2 className="w-7 h-7 animate-spin text-zinc-300" />
                  <p className="text-xs text-zinc-400">Beregner forslag og validerer øktplan...</p>
                </div>
              ) : loadError || !data ? (
                <div className="apple-surface rounded-2xl p-6 space-y-3">
                  <p className="text-sm text-red-300">{loadError || "Kunne ikke laste bookingdata."}</p>
                  <button
                    type="button"
                    onClick={loadPlan}
                    className="apple-press px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer"
                  >
                    Last inn på nytt
                  </button>
                </div>
              ) : (
                <>
                  {/* Concurrency / Server conflict banner */}
                  {conflictBanner && (
                    <div className="rounded-2xl bg-amber-500/15 border border-amber-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 text-xs text-amber-100">
                        <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="font-semibold text-amber-200">
                            Samtidig endring oppdaget ({conflictBanner.code})
                          </div>
                          <p>{conflictBanner.message}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={loadPlan}
                        className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-black text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Last inn nyeste versjon</span>
                      </button>
                    </div>
                  )}

                  {/* Server validation error banner */}
                  {serverSaveError && (
                    <div className="rounded-2xl bg-red-500/12 border border-red-500/30 px-4 py-3 text-xs text-red-200 flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                      <span>{serverSaveError}</span>
                    </div>
                  )}

                  {/* Source drift / Sync warning */}
                  {data.sessionPlan?.sourceDiff.hasStructuralChanges && (
                    <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                          <AlertTriangle className="w-4 h-4" />
                          <span>Booking eller headsetstatus er endret etter siste lagring</span>
                        </div>
                        <button
                          type="button"
                          onClick={loadPlan}
                          className="apple-press inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Hent ferskeste tall</span>
                        </button>
                      </div>
                      <ul className="text-xs text-amber-100/90 space-y-0.5 list-disc list-inside">
                        {data.sessionPlan.sourceDiff.structuralReasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                        {data.sessionPlan.sourceDiff.warnings.map((w, i) => (
                          <li key={`w_${i}`} className="text-red-200 font-medium">
                            {w}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {data.sessionPlan?.sourceDiff.hasCosmeticChanges &&
                    !data.sessionPlan.sourceDiff.hasStructuralChanges && (
                      <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-3.5 py-2 text-xs text-zinc-300">
                        Kosmetisk oppdatering oppdaget:{" "}
                        {data.sessionPlan.sourceDiff.cosmeticReasons.join(" · ")}
                      </div>
                    )}

                  {/* Mobile collapsible compact KPI bar */}
                  {activePlan && (
                    <div className="sm:hidden">
                      <button
                        type="button"
                        onClick={() => setMobileKpiExpanded((v) => !v)}
                        className="apple-surface w-full rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                          <span className="font-semibold text-white">
                            {activePlan.metrics.minPlayMinutes}m
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-200">
                            Ferdig{" "}
                            {activePlan.metrics.estimatedEndTime ||
                              `${activePlan.metrics.estimatedEndOffsetMinutes}m`}
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-200">
                            {activePlan.metrics.headsetMetrics.fixedHeadsetPlayerCount} faste
                            {activePlan.metrics.headsetMetrics.rotatingPlayerCount > 0
                              ? ` / ${activePlan.metrics.headsetMetrics.rotatingPlayerCount} rull.`
                              : ""}
                          </span>
                          <span className="text-zinc-500">·</span>
                          <span className="text-zinc-300">
                            {activePlan.metrics.headsetMetrics.xrcadeManualAssignmentsCount} man.
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 shrink-0">
                          <span>{mobileKpiExpanded ? "Skjul" : "Detaljer"}</span>
                          {mobileKpiExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Top 4 KPI strip */}
                  {activePlan && (
                    <div
                      className={`${
                        mobileKpiExpanded ? "grid" : "hidden"
                      } sm:grid grid-cols-2 lg:grid-cols-4 gap-2.5`}
                    >
                      <div className="apple-surface rounded-2xl p-3.5 space-y-0.5">
                        <div className="text-[11px] text-zinc-400">Spilletid per spiller</div>
                        <div className="text-lg font-semibold text-white tabular-nums">
                          {activePlan.metrics.minPlayMinutes} min
                          {activePlan.metrics.maxPlayMinutes > activePlan.metrics.minPlayMinutes
                            ? `–${activePlan.metrics.maxPlayMinutes} min`
                            : ""}
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums">
                          Snitt {activePlan.metrics.avgPlayMinutes} min
                          {activePlan.metrics.potentialMaxPlayMinutes >
                          activePlan.metrics.maxPlayMinutes
                            ? ` · inntil ${activePlan.metrics.potentialMaxPlayMinutes} min med finale`
                            : ""}
                        </div>
                      </div>

                      <div className="apple-surface rounded-2xl p-3.5 space-y-0.5">
                        <div className="text-[11px] text-zinc-400">Siste kamp ferdig</div>
                        <div className="text-lg font-semibold text-white tabular-nums">
                          {activePlan.metrics.estimatedEndTime ||
                            `${activePlan.metrics.estimatedEndOffsetMinutes} min`}
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums">
                          Buffer {activePlan.timing.closingBufferMinutes} min ·{" "}
                          <span
                            className={
                              activePlan.metrics.extraFreeMinutes < 0
                                ? "text-red-300 font-semibold"
                                : "text-zinc-300"
                            }
                          >
                            {activePlan.metrics.extraFreeMinutes >= 0
                              ? `+${activePlan.metrics.extraFreeMinutes} min ekstra tid`
                              : `${activePlan.metrics.extraFreeMinutes} min over tid`}
                          </span>
                        </div>
                      </div>

                      <div className="apple-surface rounded-2xl p-3.5 space-y-0.5">
                        <div className="text-[11px] text-zinc-400">Headsetfordeling</div>
                        <div className="text-lg font-semibold text-white tabular-nums">
                          {activePlan.metrics.headsetMetrics.fixedHeadsetPlayerCount} faste
                          {activePlan.metrics.headsetMetrics.rotatingPlayerCount > 0 && (
                            <span className="text-amber-300 text-sm font-medium ml-1.5">
                              · {activePlan.metrics.headsetMetrics.rotatingPlayerCount} rullerer
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums">
                          {activePlan.metrics.headsetMetrics.uniqueHeadsetsInUseCount}/
                          {activePlan.metrics.activeHeadsetCount} headset i bruk ·{" "}
                          {activePlan.metrics.headsetMetrics.reserveHeadsetCount} i reserve
                        </div>
                      </div>

                      <div className="apple-surface rounded-2xl p-3.5 space-y-0.5">
                        <div className="text-[11px] text-zinc-400">XRcade & overlevering</div>
                        <div className="text-lg font-semibold text-white tabular-nums">
                          {activePlan.metrics.headsetMetrics.xrcadeManualAssignmentsCount} man. i XRcade
                          {activePlan.matches.some((m) => m.isDynamicPlayoff) && (
                            <span className="text-amber-300 text-xs font-medium ml-1.5">
                              + sluttspill
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 tabular-nums">
                          {activePlan.metrics.headsetMetrics.totalHeadsetSwitchesCount} spillerbytter ·{" "}
                          {activePlan.metrics.totalPhysicalHandoversCount} overleveringer
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Validation Issues */}
                  {activePlan && activePlan.issues.length > 0 && (
                    <div className="space-y-1.5">
                      {activePlan.issues.map((issue: ValidationIssue, idx: number) => (
                        <div
                          key={`${issue.code}_${idx}`}
                          className={`rounded-xl px-3.5 py-2 text-xs flex items-start gap-2 ${
                            issue.severity === "error"
                              ? "bg-red-500/12 border border-red-500/30 text-red-200"
                              : issue.severity === "warning"
                                ? "bg-amber-500/12 border border-amber-500/25 text-amber-200"
                                : "bg-white/[0.04] border border-white/[0.08] text-zinc-300"
                          }`}
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{issue.message}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tabs */}
                  <div className="flex items-center gap-1.5 border-b border-white/[0.08] pb-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab("proposals")}
                      className={`apple-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm cursor-pointer ${
                        activeTab === "proposals"
                          ? "bg-white text-black font-semibold"
                          : "bg-white/[0.06] text-zinc-300 hover:text-white font-medium"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Forslag ({liveProposals.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("schedule")}
                      className={`apple-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm cursor-pointer ${
                        activeTab === "schedule"
                          ? "bg-white text-black font-semibold"
                          : "bg-white/[0.06] text-zinc-300 hover:text-white font-medium"
                      }`}
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Kampplan ({activePlan?.metrics.matchCount ?? 0})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("players")}
                      className={`apple-press inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm cursor-pointer ${
                        activeTab === "players"
                          ? "bg-white text-black font-semibold"
                          : "bg-white/[0.06] text-zinc-300 hover:text-white font-medium"
                      }`}
                    >
                      <RectangleGoggles className="w-3.5 h-3.5" />
                      <span>Spillere & Headset</span>
                    </button>
                  </div>

                  {/* TAB 1: PROPOSALS */}
                  {activeTab === "proposals" && (
                    <div className="space-y-5">
                      {/* Planning Priority */}
                      <div className="space-y-2">
                        <label className="text-xs font-medium text-zinc-300 block">
                          Planleggingsprioritet
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                          {PRIORITY_OPTIONS.map((opt) => {
                            const selected = (config.planningPriority ?? "balanced") === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setConfig((prev) => ({ ...prev, planningPriority: opt.id }))
                                }
                                className={`apple-press text-left rounded-2xl p-3.5 border transition-colors cursor-pointer space-y-1 ${
                                  selected
                                    ? "bg-white/[0.12] border-white/40 text-white"
                                    : "bg-white/[0.03] border-white/[0.08] text-zinc-300 hover:bg-white/[0.07]"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold">{opt.title}</span>
                                  {selected && <CheckCircle2 className="w-3.5 h-3.5 text-white shrink-0" />}
                                </div>
                                <p className="text-[11px] text-zinc-400 leading-snug">
                                  {opt.description}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Quick controls: Match Duration + Squad Count */}
                      <div className="apple-surface rounded-2xl p-4 space-y-4">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="space-y-1.5">
                            <span className="text-xs font-medium text-zinc-300 block">
                              Kamplengde (minutter)
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {SESSION_PLANNER_DEFAULTS.QUICK_MATCH_DURATIONS.map((mins) => (
                                <button
                                  key={mins}
                                  type="button"
                                  onClick={() =>
                                    setConfig((prev) => ({ ...prev, matchDurationMinutes: mins }))
                                  }
                                  className={`apple-press px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                                    config.matchDurationMinutes === mins
                                      ? "bg-white text-black font-semibold"
                                      : "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                                  }`}
                                >
                                  {mins} min
                                </button>
                              ))}
                              <input
                                type="number"
                                min={3}
                                max={45}
                                value={config.matchDurationMinutes ?? 10}
                                onChange={(e) =>
                                  setConfig((prev) => ({
                                    ...prev,
                                    matchDurationMinutes: Math.max(3, Math.min(45, Number(e.target.value) || 10)),
                                  }))
                                }
                                aria-label="Egendefinert kamplengde i minutter"
                                className="w-20 px-2.5 py-1 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white text-center focus:outline-none focus:border-white/35"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <span className="text-xs font-medium text-zinc-300 block">
                              Lagantall i forslag
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setProposalSquadMode("auto")}
                                className={`apple-press px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                                  proposalSquadMode === "auto"
                                    ? "bg-white text-black font-semibold"
                                    : "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                                }`}
                              >
                                Auto (anbefalt)
                              </button>
                              <select
                                value={proposalSquadMode === "auto" ? "" : String(proposalSquadMode)}
                                onChange={(e) =>
                                  setProposalSquadMode(
                                    e.target.value ? Number(e.target.value) : "auto"
                                  )
                                }
                                aria-label="Velg bestemt antall lag"
                                className="px-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                              >
                                <option value="">Velg antall...</option>
                                {Array.from({ length: 19 }, (_, idx) => idx + 2).map((cnt) => (
                                  <option key={cnt} value={cnt}>
                                    {cnt} lag
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>

                        {/* Progressive Disclosure: Advanced Settings */}
                        <div className="border-t border-white/[0.07] pt-3">
                          <button
                            type="button"
                            onClick={() => setShowAdvanced((v) => !v)}
                            className="flex items-center gap-2 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Avanserte tider, minimum spilletid & standardmap</span>
                            {showAdvanced ? (
                              <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                            )}
                          </button>

                          {showAdvanced && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-4">
                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">
                                  Ønsket min. spilletid (min)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={180}
                                  value={config.minPlayTimeMinutes ?? 20}
                                  onChange={(e) =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      minPlayTimeMinutes: Math.max(0, Number(e.target.value) || 0),
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">
                                  Absolutt minimumskrav (valgfritt, min)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={180}
                                  placeholder="Ingen absolutt grense"
                                  value={config.hardMinPlayTimeMinutes ?? ""}
                                  onChange={(e) =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      hardMinPlayTimeMinutes: e.target.value
                                        ? Math.max(0, Number(e.target.value))
                                        : undefined,
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/35"
                                />
                              </div>

                              <div className="space-y-1 flex flex-col justify-end">
                                <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer py-2">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(config.allowMinPlayTimeDeviation)}
                                    onChange={(e) =>
                                      setConfig((prev) => ({
                                        ...prev,
                                        allowMinPlayTimeDeviation: e.target.checked,
                                      }))
                                    }
                                    className="rounded border-white/20 bg-black/60"
                                  />
                                  <span>Godkjenn avvik fra absolutt minimum</span>
                                </label>
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">
                                  Briefing & lobby (min)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={60}
                                  value={config.briefingMinutes ?? 12}
                                  onChange={(e) =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      briefingMinutes: Math.max(0, Number(e.target.value) || 0),
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">
                                  Overgang samme / bytte av headset (min)
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="number"
                                    min={0}
                                    max={30}
                                    value={config.sameHeadsetTransitionMinutes ?? 3}
                                    onChange={(e) =>
                                      setConfig((prev) => ({
                                        ...prev,
                                        sameHeadsetTransitionMinutes: Math.max(0, Number(e.target.value) || 0),
                                      }))
                                    }
                                    aria-label="Overgang uten headsetbytte"
                                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={30}
                                    value={config.swapHeadsetTransitionMinutes ?? 8}
                                    onChange={(e) =>
                                      setConfig((prev) => ({
                                        ...prev,
                                        swapHeadsetTransitionMinutes: Math.max(0, Number(e.target.value) || 0),
                                      }))
                                    }
                                    aria-label="Overgang med headsetbytte"
                                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                  />
                                </div>
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">
                                  Nødvendig sluttbuffer (min)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={60}
                                  value={config.closingBufferMinutes ?? 10}
                                  onChange={(e) =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      closingBufferMinutes: Math.max(0, Number(e.target.value) || 0),
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">Standardmap</label>
                                <select
                                  value={config.preferredMapId ?? ""}
                                  onChange={(e) =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      preferredMapId: e.target.value || undefined,
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                >
                                  {activeMaps.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name} {m.isDefault ? "(standard)" : ""}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">
                                  Map i 2. serie (ved dobbel serie)
                                </label>
                                <select
                                  value={config.secondSeriesMapId ?? ""}
                                  onChange={(e) =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      secondSeriesMapId: e.target.value || undefined,
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                >
                                  <option value="">Samme som standardmap</option>
                                  {activeMaps.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] text-zinc-400">
                                  Standard game mode
                                </label>
                                <select
                                  value={config.preferredGameModeId ?? "mode_tdm"}
                                  onChange={(e) =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      preferredGameModeId: e.target.value || undefined,
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                >
                                  {activeModes
                                    .filter((gm) => gm.category === "competitive")
                                    .map((gm) => (
                                      <option key={gm.id} value={gm.id}>
                                        {gm.code} · {gm.name}
                                      </option>
                                    ))}
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Proposal Comparison Cards (11 key figures) */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {liveProposals.map((prop) => {
                          const isCurrent =
                            !customMatches &&
                            config.format === prop.format &&
                            planSquadCount === prop.squadCount &&
                            (config.matchDurationMinutes ?? 10) === prop.matchDurationMinutes;

                          const belowDesiredMin =
                            prop.guaranteedMinPlayMinutes <
                            (config.minPlayTimeMinutes ??
                              SESSION_PLANNER_DEFAULTS.MIN_PLAY_TIME_DEFAULT_MINUTES);
                          const belowHardMin =
                            typeof config.hardMinPlayTimeMinutes === "number" &&
                            prop.guaranteedMinPlayMinutes < config.hardMinPlayTimeMinutes;

                          return (
                            <div
                              key={prop.id}
                              className={`apple-surface-raised rounded-2xl p-4 flex flex-col justify-between gap-3.5 border ${
                                isCurrent
                                  ? "border-white/40 bg-white/[0.08]"
                                  : "border-white/[0.08]"
                              }`}
                            >
                              <div className="space-y-3">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <h3 className="text-sm font-semibold text-white">
                                        {prop.formatLabel}
                                      </h3>
                                      {prop.isRecommended && (
                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white text-black">
                                          Anbefalt
                                        </span>
                                      )}
                                      {prop.plan.hasErrors && (
                                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-red-500/20 text-red-200">
                                          Avvik / konflikt
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-zinc-400 mt-0.5">
                                      {prop.squadCount} lag ({prop.squadSizes.join(" / ")}) ·{" "}
                                      {prop.plan.metrics.mandatoryMatchCount} oblig.
                                      {prop.plan.metrics.optionalMatchCount > 0
                                        ? ` + ${prop.plan.metrics.optionalMatchCount} valgfrie`
                                        : ""}{" "}
                                      · {prop.matchDurationMinutes} min/kamp
                                    </p>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                                  <div className="rounded-xl bg-black/35 px-2.5 py-2">
                                    <div className="text-[10px] text-zinc-500">Min. spilletid</div>
                                    <div
                                      className={`font-semibold tabular-nums ${
                                        belowHardMin
                                          ? "text-red-300"
                                          : belowDesiredMin
                                            ? "text-amber-300"
                                            : "text-white"
                                      }`}
                                    >
                                      {prop.guaranteedMinPlayMinutes} min
                                    </div>
                                    <div className="text-[10px] text-zinc-500 tabular-nums">
                                      snitt {prop.avgPlayMinutes}m
                                    </div>
                                  </div>

                                  <div className="rounded-xl bg-black/35 px-2.5 py-2">
                                    <div className="text-[10px] text-zinc-500">Siste kamp ferdig</div>
                                    <div className="font-semibold text-white tabular-nums">
                                      {prop.estimatedEndTime || `${prop.estimatedEndOffsetMinutes}m`}
                                    </div>
                                    <div className="text-[10px] text-zinc-400 tabular-nums">
                                      +{prop.plan.metrics.extraFreeMinutes}m ekstra ·{" "}
                                      {prop.plan.timing.closingBufferMinutes}m buffer
                                    </div>
                                  </div>

                                  <div className="rounded-xl bg-black/35 px-2.5 py-2 col-span-2 sm:col-span-1">
                                    <div className="text-[10px] text-zinc-500">Headset / XRcade</div>
                                    <div className="font-semibold text-white tabular-nums">
                                      {prop.fixedHeadsetPlayerCount} faste ·{" "}
                                      <span
                                        className={
                                          prop.rotatingPlayerCount > 0 ? "text-amber-300" : ""
                                        }
                                      >
                                        {prop.rotatingPlayerCount} rull.
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-zinc-400 tabular-nums">
                                      {prop.xrcadeManualAssignmentsCount} man. XRcade ·{" "}
                                      {prop.plan.metrics.headsetMetrics.totalHeadsetSwitchesCount} bytter ·{" "}
                                      {prop.plan.metrics.totalPhysicalHandoversCount} overl.
                                    </div>
                                  </div>
                                </div>

                                {(belowDesiredMin || prop.warnings.length > 0) && (
                                  <div className="space-y-1 text-[11px]">
                                    {belowHardMin ? (
                                      <div className="text-red-300">
                                        • Under absolutt minimum ({config.hardMinPlayTimeMinutes} min)
                                      </div>
                                    ) : belowDesiredMin ? (
                                      <div className="text-amber-300">
                                        • Under ønsket minimum ({config.minPlayTimeMinutes ?? 20} min)
                                      </div>
                                    ) : null}
                                    {prop.warnings.slice(0, 2).map((w, i) => (
                                      <div key={i} className="text-amber-200/90">
                                        • {w}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleSelectProposal(prop)}
                                className={`apple-press w-full py-2 px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                                  isCurrent
                                    ? "bg-white text-black"
                                    : "bg-white/[0.1] hover:bg-white/[0.18] text-white"
                                }`}
                              >
                                {isCurrent ? "Aktivt oppsett (åpne kampplan)" : "Velg forslag"}
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Safe Squad Transfer Box */}
                      {squadCountDiffersFromBooking && (
                        <div
                          className={`rounded-2xl p-4 border space-y-2.5 ${
                            requiresOverwriteConfirmation
                              ? "bg-amber-500/10 border-amber-500/30"
                              : "apple-surface border-white/10"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <Users className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
                            <div className="space-y-1 text-xs">
                              <div className="font-semibold text-white">
                                Overfør {planSquadCount} lag til bookingens laginndeling (nåværende: {bookingSquadCount} lag)
                              </div>
                              <p className="text-zinc-300 leading-relaxed">
                                {requiresOverwriteConfirmation
                                  ? `Kunden har allerede registrert ${validPlayerNamesCount > 0 ? `${validPlayerNamesCount} spillernavn` : "klargjort laginndeling"}. Hvis du overfører ${planSquadCount} lag, blir nåværende lagfordeling på bookingen rebalansert.`
                                  : "Kunden har ikke fylt ut navneliste ennå. Du kan oppdatere bookingens lagantall samtidig som du lagrer øktplanen."}
                              </p>
                            </div>
                          </div>

                          <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={syncSquadCountOnSave}
                              onChange={(e) => {
                                setSyncSquadCountOnSave(e.target.checked);
                                if (!e.target.checked) setConfirmCustomerOverwrite(false);
                              }}
                              className="rounded border-white/20 bg-black/60"
                            />
                            <span>Oppdater bookingen til {planSquadCount} lag når jeg lagrer planen</span>
                          </label>

                          {syncSquadCountOnSave && requiresOverwriteConfirmation && (
                            <label className="flex items-center gap-2 text-xs font-medium text-amber-200 cursor-pointer pl-5">
                              <input
                                type="checkbox"
                                checked={confirmCustomerOverwrite}
                                onChange={(e) => setConfirmCustomerOverwrite(e.target.checked)}
                                className="rounded border-amber-400/50 bg-black/60"
                              />
                              <span>
                                Bekreft at kundens eksisterende lagfordeling kan oppdateres til {planSquadCount} lag
                              </span>
                            </label>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: EDITABLE MATCH SCHEDULE */}
                  {activeTab === "schedule" && activePlan && (
                    <div className="space-y-5">
                      {/* Natural rest vs shared breaks clarification */}
                      {restMetrics && (
                        <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] px-4 py-3 text-xs text-zinc-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-start gap-2.5">
                            <Clock className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                            {restMetrics.hasNaturalSquadRotation ? (
                              <span>
                                <strong className="text-white">Naturlig lagrotasjon ({activePlan.metrics.squadCount} lag):</strong>{" "}
                                Tid mellom egne kamper:{" "}
                                {restMetrics.minRestBetweenOwnMatchesMinutes ===
                                restMetrics.maxRestBetweenOwnMatchesMinutes
                                  ? `${restMetrics.avgRestBetweenOwnMatchesMinutes} min`
                                  : `${restMetrics.minRestBetweenOwnMatchesMinutes}–${restMetrics.maxRestBetweenOwnMatchesMinutes} min (snitt ${restMetrics.avgRestBetweenOwnMatchesMinutes} min)`}
                                .{" "}
                                {restMetrics.maxConsecutiveMatchesForAnySquad <= 1
                                  ? "Ingen lag spiller to kamper på rad."
                                  : `${restMetrics.squadsWithBackToBackCount} lag har inntil ${restMetrics.maxConsecutiveMatchesForAnySquad} kamper på rad (${restMetrics.maxContinuousPlayMinutesForAnySquad} min spilletid + overgang).`}{" "}
                                Fellespauser nedenfor stopper hele arenaen.
                              </span>
                            ) : (
                              <span>
                                <strong className="text-white">2 lag:</strong> Begge lagene spiller hver kamp (3/8 min overgang). Legg inn manuell fellespause nedenfor hvis gruppen ønsker pizza eller pause.
                              </span>
                            )}
                          </div>
                          {customMatches && (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomMatches(null);
                                setPlayoffResolutions({});
                              }}
                              className="apple-press inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-[11px] shrink-0 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Tilbakestill standardkamper</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Shared Breaks */}
                      <div className="apple-surface rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-white">
                            <Coffee className="w-4 h-4 text-zinc-400" />
                            <span>Fellespauser (hele arenaen stopper)</span>
                          </div>
                          <span className="text-[11px] text-zinc-400">
                            Totalt {activePlan.metrics.totalBreakMinutes} min pause
                          </span>
                        </div>

                        {activePlan.breaks.length > 0 && (
                          <div className="space-y-2">
                            {activePlan.breaks.map((brk) => (
                              <div
                                key={brk.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/40 border border-white/[0.08] px-3 py-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-zinc-300">
                                    {brk.startTimeLabel || `${brk.startOffsetMinutes}m`}–
                                    {brk.endTimeLabel || `${brk.endOffsetMinutes}m`}
                                  </span>
                                  <span className="font-medium text-white">{brk.title}</span>
                                  <span className="text-zinc-400">({brk.durationMinutes} min)</span>
                                  <span className="text-[11px] text-zinc-500">
                                    {brk.afterMatchOrder === 0
                                      ? "Ved ankomst (før briefing)"
                                      : `Etter kamp ${brk.afterMatchOrder}`}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveBreak(brk.id)}
                                  className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-zinc-400 hover:text-red-300 cursor-pointer"
                                  aria-label={`Fjern ${brk.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <form
                          onSubmit={handleAddBreak}
                          className="grid grid-cols-1 sm:grid-cols-[1fr_95px_155px_auto] gap-2 pt-1"
                        >
                          <input
                            type="text"
                            value={newBreakTitle}
                            onChange={(e) => setNewBreakTitle(e.target.value)}
                            placeholder="F.eks. Pizzapause"
                            className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                          />
                          <input
                            type="number"
                            min={5}
                            max={180}
                            value={newBreakMinutes}
                            onChange={(e) => setNewBreakMinutes(Number(e.target.value) || 15)}
                            aria-label="Pausevarighet i minutter"
                            className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white text-center focus:outline-none focus:border-white/35"
                          />
                          <select
                            value={newBreakAfterOrder}
                            onChange={(e) => setNewBreakAfterOrder(Number(e.target.value))}
                            aria-label="Plassering av pause"
                            className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                          >
                            <option value={0}>Ved ankomst</option>
                            {activePlan.matches.map((m) => (
                              <option key={m.id} value={m.order}>
                                Etter kamp {m.order}
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            className="apple-press inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-white text-xs font-semibold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Legg til pause</span>
                          </button>
                        </form>
                        <label className="inline-flex items-center gap-2 text-[11px] text-zinc-400 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newBreakAllowsPrep}
                            onChange={(e) => setNewBreakAllowsPrep(e.target.checked)}
                            className="rounded border-white/20 bg-black/60"
                          />
                          <span>Gamemaster kan klargjøre headsetbytte i denne pausen</span>
                        </label>
                      </div>

                      {/* Matches Timeline */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
                            Kamper ({activePlan.matches.length})
                          </h3>
                          <button
                            type="button"
                            onClick={handleAddMatch}
                            className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] text-white text-xs font-semibold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Legg til kamp</span>
                          </button>
                        </div>

                        {activePlan.matches.map((match, idx) => {
                          const selectedMap = data.catalog.maps.find((m) => m.id === match.mapId);
                          const mapOptions = activeMaps.some((m) => m.id === match.mapId)
                            ? activeMaps
                            : selectedMap
                              ? [...activeMaps, selectedMap]
                              : activeMaps;
                          const modePool = selectedMap
                            ? data.catalog.gameModes.filter(
                                (gm) =>
                                  selectedMap.supportedModeIds.includes(gm.id) &&
                                  (gm.isActive || gm.id === match.gameModeId)
                              )
                            : activeModes;

                          const isRosterOpen = expandedMatchRosterId === match.id;
                          const homeSquad = activePlan.squads.find(
                            (s) => s.squadIndex === match.home.squadIndex
                          );
                          const awaySquad = activePlan.squads.find(
                            (s) => s.squadIndex === match.away.squadIndex
                          );

                          return (
                            <div
                              key={match.id}
                              className="apple-surface-raised rounded-2xl p-3.5 sm:p-4 space-y-3 border border-white/[0.08]"
                            >
                              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-white/[0.08] text-white font-semibold">
                                    K{match.order}
                                  </span>
                                  <span className="text-xs font-mono text-zinc-300 tabular-nums">
                                    {match.startTimeLabel || `${match.startOffsetMinutes}m`}–
                                    {match.endTimeLabel || `${match.endOffsetMinutes}m`}
                                  </span>
                                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-black/40 text-zinc-400">
                                    {match.transitionReason === "briefing"
                                      ? `Briefing ${match.transitionBeforeMinutes}m`
                                      : `${match.transitionBeforeMinutes}m overgang${
                                          match.handoverHeadsetCount > 0
                                            ? ` (${match.handoverHeadsetCount} bytter)`
                                            : ""
                                        }`}
                                  </span>
                                  {match.isDynamicPlayoff && (
                                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300">
                                      Dynamisk sluttspill
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveMatch(match.id, -1)}
                                    aria-label={`Flytt kamp ${match.order} opp`}
                                    className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === activePlan.matches.length - 1}
                                    onClick={() => handleMoveMatch(match.id, 1)}
                                    aria-label={`Flytt kamp ${match.order} ned`}
                                    className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 disabled:opacity-30 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteMatch(match.id)}
                                    aria-label={`Fjern kamp ${match.order}`}
                                    className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-zinc-400 hover:text-red-300 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Teams, Duration, Map, Mode, Mandatory */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                                {/* Home vs Away */}
                                {match.home.kind === "squad" && match.away.kind === "squad" ? (
                                  <div className="sm:col-span-2 grid grid-cols-[1fr_auto_1fr] items-center gap-1.5">
                                    <select
                                      value={match.home.squadIndex ?? 0}
                                      onChange={(e) => {
                                        const sqIdx = Number(e.target.value);
                                        const sq = activePlan.squads.find((s) => s.squadIndex === sqIdx);
                                        handleUpdateMatch(match.id, (d) => ({
                                          ...d,
                                          home: {
                                            kind: "squad",
                                            squadIndex: sqIdx,
                                            label: sq?.name || getDefaultSquadName(sqIdx),
                                          },
                                          homeActivePlayerIds: undefined,
                                        }));
                                      }}
                                      aria-label={`Hjemmelag kamp ${match.order}`}
                                      className="w-full px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                    >
                                      {activePlan.squads.map((sq) => (
                                        <option key={sq.squadIndex} value={sq.squadIndex}>
                                          {sq.name}
                                        </option>
                                      ))}
                                    </select>
                                    <span className="text-[11px] text-zinc-500 px-1">vs</span>
                                    <select
                                      value={match.away.squadIndex ?? 1}
                                      onChange={(e) => {
                                        const sqIdx = Number(e.target.value);
                                        const sq = activePlan.squads.find((s) => s.squadIndex === sqIdx);
                                        handleUpdateMatch(match.id, (d) => ({
                                          ...d,
                                          away: {
                                            kind: "squad",
                                            squadIndex: sqIdx,
                                            label: sq?.name || getDefaultSquadName(sqIdx),
                                          },
                                          awayActivePlayerIds: undefined,
                                        }));
                                      }}
                                      aria-label={`Bortelag kamp ${match.order}`}
                                      className="w-full px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                    >
                                      {activePlan.squads.map((sq) => (
                                        <option key={sq.squadIndex} value={sq.squadIndex}>
                                          {sq.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ) : (
                                  <div className="sm:col-span-2 space-y-1.5">
                                    <div className="text-xs font-medium text-white px-2.5 py-1.5 rounded-xl bg-black/35 border border-white/[0.07]">
                                      {match.home.label} vs {match.away.label}
                                    </div>
                                    {/* Dynamic playoff resolution selector */}
                                    <div className="grid grid-cols-2 gap-1.5">
                                      <select
                                        value={playoffResolutions[match.id]?.homeSquadIndex ?? ""}
                                        onChange={(e) => {
                                          const hVal = e.target.value;
                                          if (hVal === "") {
                                            setPlayoffResolutions((prev) => {
                                              const next = { ...prev };
                                              delete next[match.id];
                                              return next;
                                            });
                                            return;
                                          }
                                          const awayFallback =
                                            playoffResolutions[match.id]?.awaySquadIndex ??
                                            (Number(hVal) === 0 ? 1 : 0);
                                          setPlayoffResolutions((prev) => ({
                                            ...prev,
                                            [match.id]: {
                                              homeSquadIndex: Number(hVal),
                                              awaySquadIndex: awayFallback,
                                            },
                                          }));
                                        }}
                                        aria-label={`Velg finalist hjemme kamp ${match.order}`}
                                        className="w-full px-2 py-1 rounded-lg bg-black/50 border border-white/10 text-base sm:text-xs text-zinc-200"
                                      >
                                        <option value="">Sett hjemmelag når klart</option>
                                        {activePlan.squads.map((sq) => (
                                          <option key={sq.squadIndex} value={sq.squadIndex}>
                                            {sq.name}
                                          </option>
                                        ))}
                                      </select>
                                      <select
                                        value={playoffResolutions[match.id]?.awaySquadIndex ?? ""}
                                        onChange={(e) => {
                                          const aVal = e.target.value;
                                          if (aVal === "") return;
                                          const homeFallback =
                                            playoffResolutions[match.id]?.homeSquadIndex ??
                                            (Number(aVal) === 0 ? 1 : 0);
                                          setPlayoffResolutions((prev) => ({
                                            ...prev,
                                            [match.id]: {
                                              homeSquadIndex: homeFallback,
                                              awaySquadIndex: Number(aVal),
                                            },
                                          }));
                                        }}
                                        aria-label={`Velg finalist borte kamp ${match.order}`}
                                        className="w-full px-2 py-1 rounded-lg bg-black/50 border border-white/10 text-base sm:text-xs text-zinc-200"
                                      >
                                        <option value="">Sett bortelag når klart</option>
                                        {activePlan.squads.map((sq) => (
                                          <option key={sq.squadIndex} value={sq.squadIndex}>
                                            {sq.name}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>
                                )}

                                {/* Map */}
                                <select
                                  value={match.mapId ?? ""}
                                  onChange={(e) => {
                                    const nextMap = data.catalog.maps.find((m) => m.id === e.target.value);
                                    const firstMode = nextMap
                                      ? data.catalog.gameModes.find(
                                          (gm) => gm.isActive && nextMap.supportedModeIds.includes(gm.id)
                                        )
                                      : undefined;
                                    handleUpdateMatch(match.id, (d) => ({
                                      ...d,
                                      mapId: nextMap?.id,
                                      mapName: nextMap?.name,
                                      ...(nextMap &&
                                      d.gameModeId &&
                                      !nextMap.supportedModeIds.includes(d.gameModeId) &&
                                      firstMode
                                        ? {
                                            gameModeId: firstMode.id,
                                            gameModeName: firstMode.name,
                                            gameModeCategory: firstMode.category,
                                          }
                                        : {}),
                                    }));
                                  }}
                                  aria-label={`Map kamp ${match.order}`}
                                  className="w-full px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                >
                                  {mapOptions.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.name} {!m.isActive ? "(deaktivert)" : ""}
                                    </option>
                                  ))}
                                </select>

                                {/* Game Mode */}
                                <select
                                  value={match.gameModeId ?? ""}
                                  onChange={(e) => {
                                    const nextMode = data.catalog.gameModes.find(
                                      (gm) => gm.id === e.target.value
                                    );
                                    handleUpdateMatch(match.id, (d) => ({
                                      ...d,
                                      gameModeId: nextMode?.id,
                                      gameModeName: nextMode?.name,
                                      gameModeCategory: nextMode?.category,
                                    }));
                                  }}
                                  aria-label={`Game mode kamp ${match.order}`}
                                  className="w-full px-2.5 py-1.5 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                                >
                                  {modePool.map((gm) => (
                                    <option key={gm.id} value={gm.id}>
                                      {gm.code} · {gm.name}
                                    </option>
                                  ))}
                                </select>

                                {/* Duration + Mandatory */}
                                <div className="flex items-center gap-2">
                                  <input
                                    type="number"
                                    min={3}
                                    max={45}
                                    value={match.durationMinutes}
                                    onChange={(e) =>
                                      handleUpdateMatch(match.id, (d) => ({
                                        ...d,
                                        durationMinutes: Math.max(
                                          3,
                                          Math.min(45, Number(e.target.value) || 10)
                                        ),
                                      }))
                                    }
                                    aria-label={`Kamplengde kamp ${match.order}`}
                                    className="w-16 px-2 py-1.5 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white text-center focus:outline-none focus:border-white/35"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateMatch(match.id, (d) => ({
                                        ...d,
                                        isMandatory: !d.isMandatory,
                                      }))
                                    }
                                    className={`apple-press flex-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer border ${
                                      match.isMandatory
                                        ? "bg-white/[0.1] text-white border-white/20"
                                        : "bg-black/40 text-zinc-400 border-white/[0.08]"
                                    }`}
                                  >
                                    {match.isMandatory ? "Oblig." : "Valgfri"}
                                  </button>
                                </div>
                              </div>

                              {/* Playoff XRcade override notice */}
                              {match.playoffXrcadeOverrides &&
                                match.playoffXrcadeOverrides.length > 0 && (
                                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-200">
                                    <strong>Sluttspill XRcade-overstyring:</strong>{" "}
                                    {match.playoffXrcadeOverrides
                                      .map(
                                        (ov) =>
                                          `${ov.displayName} → ${ov.assignedPlayoffHeadset}${
                                            ov.originalImportedHeadset
                                              ? ` (import: ${ov.originalImportedHeadset})`
                                              : ""
                                          }`
                                      )
                                      .join(" · ")}
                                  </div>
                                )}

                              {/* Collapsible Active Roster & Substitutes per match */}
                              {!match.isDynamicPlayoff && homeSquad && awaySquad && (
                                <div className="pt-1 border-t border-white/[0.06]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedMatchRosterId(isRosterOpen ? null : match.id)
                                    }
                                    className="flex items-center gap-1.5 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                                  >
                                    <Layers className="w-3.5 h-3.5" />
                                    <span>
                                      Lagoppstilling & innbyttere (
                                      {match.homeActivePlayerIds?.length ?? 0}v
                                      {match.awayActivePlayerIds?.length ?? 0}
                                      {match.homeBenchedPlayerIds.length +
                                        match.awayBenchedPlayerIds.length >
                                      0
                                        ? ` · ${
                                            match.homeBenchedPlayerIds.length +
                                            match.awayBenchedPlayerIds.length
                                          } på benk`
                                        : ""}
                                      )
                                    </span>
                                  </button>

                                  {isRosterOpen && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5">
                                      {(
                                        [
                                          { side: "home" as const, squad: homeSquad, activeIds: match.homeActivePlayerIds || [] },
                                          { side: "away" as const, squad: awaySquad, activeIds: match.awayActivePlayerIds || [] },
                                        ] as const
                                      ).map((sideObj) => (
                                        <div
                                          key={sideObj.side}
                                          className="rounded-xl bg-black/35 p-2.5 space-y-1.5"
                                        >
                                          <div className="text-[11px] font-semibold text-zinc-300">
                                            {sideObj.squad.name}
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            {sideObj.squad.playerIds.map((pid) => {
                                              const p = activePlan.players.find(
                                                (x) => x.playerId === pid
                                              );
                                              const isActive = sideObj.activeIds.includes(pid);
                                              const hs = match.headsetAssignments[pid];
                                              return (
                                                <button
                                                  key={pid}
                                                  type="button"
                                                  onClick={() =>
                                                    handleTogglePlayerActiveInMatch(
                                                      match,
                                                      sideObj.side,
                                                      pid
                                                    )
                                                  }
                                                  className={`apple-press inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] cursor-pointer ${
                                                    isActive
                                                      ? "bg-white/[0.12] text-white border border-white/20"
                                                      : "bg-black/40 text-zinc-500 border border-white/[0.06]"
                                                  }`}
                                                >
                                                  <span>{p?.displayName || pid}</span>
                                                  {isActive && hs ? (
                                                    <span className="font-mono text-[10px] text-emerald-300">
                                                      {hs}
                                                    </span>
                                                  ) : (
                                                    <span className="text-[10px] text-zinc-500">
                                                      Benk
                                                    </span>
                                                  )}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 3: PLAYERS & HEADSETS */}
                  {activeTab === "players" && activePlan && (
                    <div className="space-y-4">
                      <div className="apple-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 text-xs">
                          <div className="font-semibold text-white">
                            Headsetfordeling & XRcade-import
                          </div>
                          <p className="text-zinc-400">
                            Spillere som bruker samme headset i alle sine kamper får{" "}
                            <code className="text-zinc-200">preferredHeadset</code> i JSON (også ved
                            konfliktfri deling på tvers av lag). Rullerende spillere utelater{" "}
                            <code className="text-zinc-200">preferredHeadset</code> for manuell tildeling per kamp.
                          </p>
                        </div>

                        <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={handleCopyJsonFromPlanner}
                            disabled={!canCopySavedJson}
                            className="apple-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-black text-xs font-semibold shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {copiedJson ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Kopiert JSON</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Kopier XRcade JSON</span>
                              </>
                            )}
                          </button>
                          {!canCopySavedJson && (
                            <span className="text-[11px] text-amber-300">
                              {!data?.sessionPlan || hasUnsavedChanges
                                ? "Lagre øktplanen først for å kopiere XRcade JSON"
                                : "Revalider og lagre planen før kopiering"}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {activePlan.squads.map((squad) => {
                          const members = activePlan.playerSummaries.filter(
                            (ps) => ps.squadIndex === squad.squadIndex
                          );
                          return (
                            <div
                              key={squad.squadIndex}
                              className="apple-surface-raised rounded-2xl p-4 space-y-2.5"
                            >
                              <div className="flex items-center justify-between">
                                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                                  {squad.name}
                                </h4>
                                <span className="text-[11px] text-zinc-400">
                                  {members.length} spillere
                                </span>
                              </div>
                              <div className="space-y-1.5">
                                {members.map((ps) => {
                                  const matchChips = Object.entries(ps.perMatchHeadsets).map(
                                    ([mid, hs]) => {
                                      const m = activePlan.matches.find((x) => x.id === mid);
                                      return `K${m?.order ?? "?"}: ${hs}`;
                                    }
                                  );
                                  return (
                                    <div
                                      key={ps.playerId}
                                      className="rounded-xl bg-black/40 px-3 py-2 flex flex-col gap-1 text-xs"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-white truncate">
                                          {ps.displayName}
                                        </span>
                                        <div className="flex items-center gap-2 shrink-0">
                                          <span className="text-[11px] text-zinc-400 tabular-nums">
                                            {ps.guaranteedPlayMinutes} min ({ps.guaranteedMatchCount}k)
                                          </span>
                                          {ps.fixedHeadset ? (
                                            <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300">
                                              {ps.fixedHeadset}
                                            </span>
                                          ) : ps.isRotating ? (
                                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 font-medium">
                                              Rullerer
                                            </span>
                                          ) : (
                                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.07] text-zinc-400">
                                              Ingen kamp
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      {matchChips.length > 0 && (
                                        <div className="text-[10px] font-mono text-zinc-400">
                                          {matchChips.join(" · ")}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer Actions */}
            {data && !loading && (
              <div className="apple-chrome px-4 sm:px-6 py-3.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
                <div className="flex items-center gap-2">
                  {data.sessionPlan && !confirmDeletePlan && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePlan(true)}
                      className="apple-press px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-red-500/20 text-zinc-300 hover:text-red-200 text-xs font-medium cursor-pointer"
                    >
                      Fjern / arkiver
                    </button>
                  )}
                  {data.sessionPlan && confirmDeletePlan && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={savingMode !== null}
                        onClick={() => handleDeleteOrArchive(true)}
                        className="apple-press px-3 py-1.5 rounded-xl bg-white/[0.1] text-zinc-200 text-xs font-medium cursor-pointer"
                      >
                        Arkiver
                      </button>
                      <button
                        type="button"
                        disabled={savingMode !== null}
                        onClick={() => handleDeleteOrArchive(false)}
                        className="apple-press px-3 py-1.5 rounded-xl bg-red-500/25 text-red-200 text-xs font-semibold cursor-pointer"
                      >
                        Bekreft sletting
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePlan(false)}
                        className="px-2 py-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Avbryt
                      </button>
                    </div>
                  )}

                  {data.sessionPlan && data.sessionPlan.status !== "archived" && !confirmDeletePlan && (
                    canExportSavedPdf && savedPlanVersion ? (
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`/api/admin/bookings/${bookingId}/session-plan/pdf?type=schedule&version=${savedPlanVersion}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="apple-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-zinc-200 text-xs font-medium"
                        >
                          <FileText className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Kampplan PDF</span>
                        </a>
                        <a
                          href={`/api/admin/bookings/${bookingId}/session-plan/pdf?type=roster&version=${savedPlanVersion}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="apple-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] text-zinc-200 text-xs font-medium"
                        >
                          <RectangleGoggles className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Lagoppstilling PDF</span>
                        </a>
                      </div>
                    ) : (
                      <span className="hidden sm:inline text-[11px] text-amber-300">
                        {hasUnsavedChanges
                          ? "Lagre endringer før PDF-eksport"
                          : "Revalider/rett planen før PDF-eksport"}
                      </span>
                    )
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={savingMode !== null || !activePlan}
                    onClick={() => handleSave("draft")}
                    className="apple-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/[0.09] hover:bg-white/[0.16] text-white text-xs sm:text-sm font-medium disabled:opacity-45 cursor-pointer"
                  >
                    {savingMode === "draft" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Lagre utkast</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingMode !== null || !activePlan || activePlan.hasErrors}
                    onClick={() => handleSave("ready")}
                    className="apple-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-zinc-200 text-black text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    {savingMode === "ready" ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>Lagre & merk klar</span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
