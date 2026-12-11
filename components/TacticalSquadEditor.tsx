"use client";

import React from "react";
import { Shuffle, Users } from "lucide-react";
import {
  DEFAULT_SQUAD_NAMES,
  PlayerTeamsConfig,
  TacticalSquadCount,
  changeSquadCount,
  createDefaultPlayerTeams,
  normalizePlayerTeams,
  randomizePlayerTeams,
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
}: TacticalSquadEditorProps) {
  const isEn = locale === "en";
  const isAdmin = variant === "admin";
  const safeCount = Math.max(1, players);

  const effectiveTeams =
    normalizePlayerTeams(playerTeams, safeCount) ||
    createDefaultPlayerTeams(safeCount, 2);

  const squadCounts = Array.from({ length: effectiveTeams.squadCount }, (_, sIdx) =>
    effectiveTeams.assignments.filter((a) => a === sIdx).length
  );

  const handleSquadCountChange = (nextCount: TacticalSquadCount) => {
    if (nextCount === effectiveTeams.squadCount) return;
    onPlayerTeamsChange(changeSquadCount(effectiveTeams, nextCount, safeCount));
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
      nextNames[squadIndex] = DEFAULT_SQUAD_NAMES[squadIndex];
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

  const activePillClass = isAdmin
    ? "bg-white text-black font-semibold shadow-sm"
    : "bg-[#9C39FF] text-white font-semibold shadow-sm";

  const inactivePillClass = isAdmin
    ? "text-zinc-400 hover:text-zinc-200"
    : "text-zinc-400 hover:text-zinc-200";

  const focusBorderClass = isAdmin
    ? "focus:border-white/35"
    : "focus:border-[#9C39FF]";

  const inputBgClass = isAdmin
    ? "bg-black/50 border-white/[0.08]"
    : "bg-zinc-950 border-zinc-800";

  const surfaceBoxClass = isAdmin
    ? "bg-zinc-950/60 border border-white/[0.08]"
    : "bg-zinc-950/70 border border-zinc-800";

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
            <div
              role="group"
              aria-label={isEn ? "Number of teams" : "Antall lag"}
              className="inline-flex items-center rounded-lg bg-zinc-900/90 border border-white/[0.08] p-0.5 gap-0.5"
            >
              <button
                type="button"
                onClick={() => handleSquadCountChange(2)}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                  effectiveTeams.squadCount === 2 ? activePillClass : inactivePillClass
                }`}
              >
                {isEn ? "2 teams" : "2 lag"}
              </button>
              <button
                type="button"
                onClick={() => handleSquadCountChange(3)}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                  effectiveTeams.squadCount === 3 ? activePillClass : inactivePillClass
                }`}
              >
                {isEn ? "3 teams" : "3 lag"}
              </button>
            </div>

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
            effectiveTeams.squadCount === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"
          }`}
        >
          {Array.from({ length: effectiveTeams.squadCount }).map((_, sIdx) => (
            <div key={sIdx} className="min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-1 text-[11px] text-zinc-400">
                <span>
                  {isEn ? `Team ${sIdx + 1}` : `Lag ${sIdx + 1}`}
                </span>
                <span className="tabular-nums text-zinc-500">
                  {squadCounts[sIdx]} {isEn ? "players" : "pers"}
                </span>
              </div>
              <input
                type="text"
                value={effectiveTeams.squadNames[sIdx] ?? DEFAULT_SQUAD_NAMES[sIdx]}
                onChange={(e) => handleSquadNameChange(sIdx, e.target.value)}
                onBlur={() => handleSquadNameBlur(sIdx)}
                placeholder={DEFAULT_SQUAD_NAMES[sIdx]}
                maxLength={24}
                className={`w-full min-w-0 max-w-full ${inputBgClass} border rounded-lg px-2.5 py-1.5 text-base sm:text-xs font-medium text-white outline-none ${focusBorderClass} transition-colors`}
              />
            </div>
          ))}
        </div>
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

              <div
                role="group"
                aria-label={isEn ? `Team for player ${idx + 1}` : `Lag for spiller ${idx + 1}`}
                className={`grid gap-1 shrink-0 min-w-0 ${
                  effectiveTeams.squadCount === 3 ? "grid-cols-3" : "grid-cols-2"
                }`}
              >
                {Array.from({ length: effectiveTeams.squadCount }).map((__, sIdx) => {
                  const label =
                    (effectiveTeams.squadNames[sIdx] || "").trim() || DEFAULT_SQUAD_NAMES[sIdx];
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
            </div>
          );
        })}
      </div>
    </div>
  );
}
