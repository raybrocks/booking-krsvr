"use client";

import React from "react";
import { Lock, Minus, Plus, RectangleGoggles, Shuffle, Users } from "lucide-react";
import { toast } from "sonner";
import {
  ALL_HEADSETS,
  MAX_SQUAD_COUNT,
  MIN_SQUAD_COUNT,
  PlayerTeamsConfig,
  TacticalSquadCount,
  buildTacticalArenaAssignments,
  changeSquadCount,
  clampSquadCount,
  createDefaultPlayerTeams,
  getDefaultSquadName,
  normalizeDisabledHeadsets,
  normalizePlayerTeams,
  randomizePlayerTeams,
  togglePlayerHeadsetOverride,
} from "@/lib/tactical-arena";

interface TacticalSquadEditorProps {
  players: number;
  playerNames: string[];
  onPlayerNamesChange: (names: string[]) => void;
  playerTeams: PlayerTeamsConfig | null;
  onPlayerTeamsChange: (teams: PlayerTeamsConfig) => void;
  variant?: "public" | "admin";
  locale?: "no" | "en";
  leadBookerFirstName?: string;
  lockSquadCount?: boolean;
  maxSquadCount?: number;
  disabledHeadsets?: string[];
  sessionPlanHeadsets?: Record<number, { fixedHeadset: string | null; isRotating: boolean }>;
  sessionPlanVersion?: number;
}

export default function TacticalSquadEditor({
  players,
  playerNames,
  onPlayerNamesChange,
  playerTeams,
  onPlayerTeamsChange,
  variant = "public",
  locale = "no",
  leadBookerFirstName,
  lockSquadCount = false,
  maxSquadCount = 3,
  disabledHeadsets = [],
  sessionPlanHeadsets,
  sessionPlanVersion,
}: TacticalSquadEditorProps) {
  const isEn = locale === "en";
  const isAdmin = variant === "admin";
  const safeCount = Math.max(1, players);
  const effectiveMaxSquads = clampSquadCount(maxSquadCount, MAX_SQUAD_COUNT);

  const effectiveTeams =
    normalizePlayerTeams(playerTeams, safeCount) ||
    createDefaultPlayerTeams(safeCount, 2);

  const squadCounts = Array.from({ length: effectiveTeams.squadCount }, (_, sIdx) =>
    effectiveTeams.assignments.filter((a) => a === sIdx).length
  );

  // Compute live VR1-VR10 assignments when admin edits 3+ squads
  const showAdminHeadsetControls = isAdmin && effectiveTeams.squadCount >= 3;
  const availableHeadsetCount =
    ALL_HEADSETS.length - normalizeDisabledHeadsets(disabledHeadsets).length;
  const rawAssignments = showAdminHeadsetControls
    ? buildTacticalArenaAssignments(playerNames, effectiveTeams, disabledHeadsets)
    : [];
  const hasSessionPlanHeadsets = Boolean(
    showAdminHeadsetControls && sessionPlanHeadsets && Object.keys(sessionPlanHeadsets).length > 0
  );
  const liveAssignments = hasSessionPlanHeadsets
    ? rawAssignments.map((a) => {
        const sp = sessionPlanHeadsets?.[a.playerIndex];
        if (!sp) return a;
        return {
          ...a,
          preferredHeadset: sp.fixedHeadset as typeof a.preferredHeadset,
          isRotating: sp.isRotating || !sp.fixedHeadset,
        };
      })
    : rawAssignments;
  const assignmentByPlayerIdx = new Map(
    liveAssignments.map((a) => [a.playerIndex, a])
  );
  const fixedAllocatedCount = liveAssignments.filter((a) => !a.isRotating).length;
  const rotatingAllocatedCount = liveAssignments.filter((a) => a.isRotating).length;

  const handleSquadCountChange = (nextCount: TacticalSquadCount) => {
    const clamped = clampSquadCount(nextCount, effectiveMaxSquads);
    if (clamped === effectiveTeams.squadCount) return;
    const hasNoNamesYet =
      playerNames.filter((n) => (n || "").trim().length > 0).length === 0;
    onPlayerTeamsChange(
      changeSquadCount(effectiveTeams, clamped, safeCount, {
        rebalance: hasNoNamesYet,
      })
    );
  };

  const handleSquadNameChange = (squadIndex: number, value: string) => {
    const nextNames = [...effectiveTeams.squadNames];
    nextNames[squadIndex] = value.slice(0, 24);
    onPlayerTeamsChange({
      ...effectiveTeams,
      squadNames: nextNames,
    });
  };

  const handleSquadNameBlur = (squadIndex: number) => {
    const current = (effectiveTeams.squadNames[squadIndex] || "").trim();
    if (!current) {
      const nextNames = [...effectiveTeams.squadNames];
      nextNames[squadIndex] = getDefaultSquadName(squadIndex);
      onPlayerTeamsChange({
        ...effectiveTeams,
        squadNames: nextNames,
      });
    }
  };

  const handleAssignPlayer = (playerIndex: number, squadIndex: number) => {
    const nextAssignments = [...effectiveTeams.assignments];
    while (nextAssignments.length < safeCount) {
      nextAssignments.push(0);
    }
    nextAssignments[playerIndex] = squadIndex;
    onPlayerTeamsChange({
      ...effectiveTeams,
      assignments: nextAssignments,
    });
  };

  const handleRandomize = () => {
    onPlayerTeamsChange(randomizePlayerTeams(safeCount, effectiveTeams));
  };

  const handleNameChange = (playerIndex: number, value: string) => {
    const nextNames = [...playerNames];
    while (nextNames.length < safeCount) {
      nextNames.push("");
    }
    nextNames[playerIndex] = value;
    onPlayerNamesChange(nextNames.slice(0, safeCount));
  };

  const handleToggleHeadsetMode = (playerIndex: number) => {
    const res = togglePlayerHeadsetOverride(
      effectiveTeams,
      playerIndex,
      playerNames,
      disabledHeadsets,
      safeCount
    );
    if (res.limitReached) {
      toast.error(
        `Alle ${availableHeadsetCount} aktive VR-headset er allerede tildelt. Sett en annen spiller til «Rullerer» først.`
      );
      return;
    }
    onPlayerTeamsChange(res.playerTeams);
  };

  const activePillClass = isAdmin
    ? "bg-white text-black font-semibold shadow-sm"
    : "bg-[#9C39FF] text-white font-semibold shadow-sm";

  const inactivePillClass = "text-zinc-400 hover:text-zinc-200";

  const focusBorderClass = isAdmin
    ? "focus:border-white/35"
    : "focus:border-[#9C39FF]";

  const inputBgClass = isAdmin
    ? "bg-black/50 border-white/[0.08]"
    : "bg-zinc-950 border-zinc-800";

  const surfaceBoxClass = isAdmin
    ? "bg-zinc-950/60 border border-white/[0.08]"
    : "bg-zinc-950/70 border border-zinc-800";

  const quickSquadOptions = effectiveMaxSquads >= 4 ? [2, 3, 4] : [2, 3];

  return (
    <div className="space-y-4 min-w-0">
      {/* Squad count + Randomize toolbar */}
      <div className={`${surfaceBoxClass} rounded-xl p-3 sm:p-3.5 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-zinc-400 shrink-0" />
            <span className="text-xs font-medium text-zinc-300">
              {isEn ? "Team setup" : "Lagoppsett"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {lockSquadCount ? (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900/90 border border-white/[0.08] text-xs font-medium text-zinc-200"
                title={
                  isEn
                    ? "Number of teams is configured by our gamemaster"
                    : "Antall lag er satt opp av spillverten"
                }
              >
                <Lock className="w-3 h-3 text-zinc-400" />
                <span>
                  {effectiveTeams.squadCount}{" "}
                  {isEn ? "teams · set by host" : "lag · satt av spillvert"}
                </span>
              </span>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  role="group"
                  aria-label={isEn ? "Number of teams" : "Antall lag"}
                  className="inline-flex items-center rounded-lg bg-zinc-900/90 border border-white/[0.08] p-0.5 gap-0.5"
                >
                  {quickSquadOptions.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => handleSquadCountChange(n)}
                      className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                        effectiveTeams.squadCount === n ? activePillClass : inactivePillClass
                      }`}
                    >
                      {isEn ? `${n} teams` : `${n} lag`}
                    </button>
                  ))}
                </div>

                {effectiveMaxSquads > 3 && (
                  <div className="inline-flex items-center rounded-lg bg-zinc-900/90 border border-white/[0.08] p-0.5 gap-1">
                    <button
                      type="button"
                      onClick={() => handleSquadCountChange(effectiveTeams.squadCount - 1)}
                      disabled={effectiveTeams.squadCount <= MIN_SQUAD_COUNT}
                      aria-label="Færre lag"
                      className="w-6 h-6 flex items-center justify-center rounded-md text-zinc-300 hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-xs font-semibold tabular-nums text-white px-1 min-w-[2.5rem] text-center">
                      {effectiveTeams.squadCount} lag
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSquadCountChange(effectiveTeams.squadCount + 1)}
                      disabled={effectiveTeams.squadCount >= effectiveMaxSquads}
                      aria-label="Flere lag"
                      className="w-6 h-6 flex items-center justify-center rounded-md text-zinc-300 hover:bg-white/[0.08] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleRandomize}
              title={
                isEn
                  ? "Let the computer assign players randomly and evenly into teams"
                  : "La datamaskinen fordele spillerne tilfeldig og jevnt på lagene"
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                isAdmin
                  ? "bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 border border-white/[0.1]"
                  : "bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-700/80"
              }`}
            >
              <Shuffle className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span>{isEn ? "Randomize teams" : "Trekk tilfeldige lag"}</span>
            </button>
          </div>
        </div>

        {/* Editable Team Names */}
        <div
          className={`grid gap-2 min-w-0 ${
            effectiveTeams.squadCount === 2
              ? "grid-cols-2"
              : effectiveTeams.squadCount === 3
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-2 sm:grid-cols-3"
          }`}
        >
          {Array.from({ length: effectiveTeams.squadCount }).map((_, sIdx) => {
            const defaultName = getDefaultSquadName(sIdx);
            return (
              <div key={sIdx} className="min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
                  <span>{isEn ? `Team ${sIdx + 1}` : `Lag ${sIdx + 1}`}</span>
                  <span className="tabular-nums text-zinc-500">
                    {squadCounts[sIdx]} {isEn ? "players" : "pers"}
                  </span>
                </div>
                <input
                  type="text"
                  value={effectiveTeams.squadNames[sIdx] ?? defaultName}
                  onChange={(e) => handleSquadNameChange(sIdx, e.target.value)}
                  onBlur={() => handleSquadNameBlur(sIdx)}
                  placeholder={defaultName}
                  maxLength={24}
                  className={`w-full min-w-0 max-w-full ${inputBgClass} border rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-medium text-white outline-none ${focusBorderClass} transition-colors`}
                />
              </div>
            );
          })}
        </div>

        {showAdminHeadsetControls && (
          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <RectangleGoggles className="w-3.5 h-3.5 text-zinc-400" />
              <span>
                {hasSessionPlanHeadsets
                  ? "Headset styres av lagret øktplan (trykk kun for manuell overstyring, krever revalidering)"
                  : "Ved 3+ lag: trykk på headset-merket for å veksle fast VR-nr / rullerer"}
              </span>
            </span>
            <span className="tabular-nums text-zinc-300 font-medium">
              {hasSessionPlanHeadsets
                ? `Øktplan${sessionPlanVersion ? ` v${sessionPlanVersion}` : ""}: ${fixedAllocatedCount} faste · ${rotatingAllocatedCount} rull.`
                : `${fixedAllocatedCount} / ${availableHeadsetCount} faste headset tildelt`}
            </span>
          </div>
        )}
      </div>

      {/* Players & Squad Assignment Rows */}
      <div className="space-y-2.5 min-w-0">
        {Array.from({ length: safeCount }).map((_, idx) => {
          const assignedSquad = effectiveTeams.assignments[idx] ?? 0;
          const placeholderText =
            idx === 0 && leadBookerFirstName
              ? isEn
                ? `${leadBookerFirstName} (or nickname)`
                : `${leadBookerFirstName} (eller kallenavn)`
              : isEn
              ? `First name (${idx + 1})`
              : `Fornavn (${idx + 1})`;
          const hasName = Boolean((playerNames[idx] || "").trim());
          const assignedHeadset = assignmentByPlayerIdx.get(idx);

          return (
            <div
              key={idx}
              className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl bg-zinc-950/50 border border-white/[0.06] min-w-0"
            >
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-xs font-medium text-zinc-500 w-16 shrink-0 tabular-nums">
                  {isEn ? `Player ${idx + 1}` : `Spiller ${idx + 1}`}
                </span>
                <input
                  type="text"
                  value={playerNames[idx] || ""}
                  onChange={(e) => handleNameChange(idx, e.target.value)}
                  placeholder={placeholderText}
                  className={`flex-1 min-w-0 max-w-full ${inputBgClass} border rounded-lg px-3 py-1.5 text-base sm:text-sm text-white outline-none ${focusBorderClass} transition-colors`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0 min-w-0">
                {effectiveTeams.squadCount <= 4 ? (
                  <div
                    role="group"
                    aria-label={isEn ? `Team for player ${idx + 1}` : `Lag for spiller ${idx + 1}`}
                    className={`grid gap-1 shrink-0 min-w-0 ${
                      effectiveTeams.squadCount === 2
                        ? "grid-cols-2"
                        : effectiveTeams.squadCount === 3
                        ? "grid-cols-3"
                        : "grid-cols-2 sm:grid-cols-4"
                    }`}
                  >
                    {Array.from({ length: effectiveTeams.squadCount }).map((__, sIdx) => {
                      const label =
                        (effectiveTeams.squadNames[sIdx] || "").trim() || getDefaultSquadName(sIdx);
                      const isSelected = assignedSquad === sIdx;
                      return (
                        <button
                          key={sIdx}
                          type="button"
                          onClick={() => handleAssignPlayer(idx, sIdx)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium truncate max-w-[96px] transition-colors cursor-pointer ${
                            isSelected
                              ? activePillClass
                              : isAdmin
                              ? "bg-white/[0.05] text-zinc-400 hover:text-white hover:bg-white/[0.1]"
                              : "bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800"
                          }`}
                          title={label}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <select
                    aria-label={isEn ? `Team for player ${idx + 1}` : `Lag for spiller ${idx + 1}`}
                    value={assignedSquad}
                    onChange={(e) => handleAssignPlayer(idx, Number(e.target.value))}
                    className={`min-w-[120px] max-w-[180px] ${inputBgClass} border rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-medium text-white outline-none ${focusBorderClass} cursor-pointer`}
                  >
                    {Array.from({ length: effectiveTeams.squadCount }).map((__, sIdx) => {
                      const label =
                        (effectiveTeams.squadNames[sIdx] || "").trim() || getDefaultSquadName(sIdx);
                      return (
                        <option key={sIdx} value={sIdx} className="bg-zinc-900">
                          {label}
                        </option>
                      );
                    })}
                  </select>
                )}

                {showAdminHeadsetControls && hasName && assignedHeadset && (
                  <button
                    type="button"
                    onClick={() => handleToggleHeadsetMode(idx)}
                    title={
                      assignedHeadset.preferredHeadset
                        ? `Fast headset (${assignedHeadset.preferredHeadset}) – trykk for å sette til rullering`
                        : "Rullerer – trykk for å tildele fast VR-headset"
                    }
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-mono font-semibold border transition-colors cursor-pointer shrink-0 ${
                      assignedHeadset.preferredHeadset
                        ? "bg-white/[0.1] hover:bg-white/[0.18] border-white/[0.14] text-zinc-100"
                        : "bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/30 text-amber-300"
                    }`}
                  >
                    {assignedHeadset.preferredHeadset || "Rullerer"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
