"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Info,
  Loader2,
  Map as MapIcon,
  Plus,
  RotateCcw,
  Save,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_TACTICAL_ARENA_CATALOG,
  normalizeTacticalCatalog,
  validateTacticalCatalog,
  type GameModeCategory,
  type TacticalArenaCatalog,
  type TacticalGameMode,
  type TacticalMap,
} from "@/lib/session-planner";

function buildSlugId(prefix: "map" | "mode", name: string, existingIds: Set<string>): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/å/g, "aa")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const base = `${prefix}_${clean || "ny"}`;
  if (!existingIds.has(base)) return base;
  let n = 2;
  while (existingIds.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

export default function TacticalCatalogManager() {
  const [catalog, setCatalog] = useState<TacticalArenaCatalog>(DEFAULT_TACTICAL_ARENA_CATALOG);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<string[]>([]);

  // New map form
  const [newMapName, setNewMapName] = useState("");
  const [newMapModeIds, setNewMapModeIds] = useState<string[]>(["mode_tdm", "mode_ctf"]);

  // New mode form
  const [newModeName, setNewModeName] = useState("");
  const [newModeCode, setNewModeCode] = useState("");
  const [newModeCategory, setNewModeCategory] = useState<GameModeCategory>("competitive");
  const [newModeEqualTeams, setNewModeEqualTeams] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setServerErrors([]);
    try {
      const res = await fetch("/api/admin/tactical-catalog?t=" + Date.now());
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Kunne ikke hente Tactical Arena-katalogen.");
      }
      const norm = normalizeTacticalCatalog(data.catalog);
      setCatalog(norm);
      setSavedSnapshot(JSON.stringify(norm));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Nettverksfeil ved henting av katalog.";
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const sortedMaps = useMemo(
    () => [...catalog.maps].sort((a, b) => a.sortOrder - b.sortOrder),
    [catalog.maps]
  );

  const sortedModes = useMemo(
    () => [...catalog.gameModes].sort((a, b) => a.sortOrder - b.sortOrder),
    [catalog.gameModes]
  );

  const validation = useMemo(() => validateTacticalCatalog(catalog), [catalog]);
  const isDirty = savedSnapshot !== "" && JSON.stringify(catalog) !== savedSnapshot;

  const updateMaps = (updater: (maps: TacticalMap[]) => TacticalMap[]) => {
    setServerErrors([]);
    setCatalog((prev) => {
      const nextMaps = updater(prev.maps).map((m, idx) => ({ ...m, sortOrder: idx + 1 }));
      const activeMaps = nextMaps.filter((m) => m.isActive);
      const hasDefaultActive = activeMaps.some((m) => m.isDefault);
      const normalizedMaps = nextMaps.map((m) => {
        if (!hasDefaultActive && activeMaps[0] && m.id === activeMaps[0].id) {
          return { ...m, isDefault: true };
        }
        if (!m.isActive && m.isDefault) {
          return { ...m, isDefault: false };
        }
        return m;
      });
      return { ...prev, maps: normalizedMaps };
    });
  };

  const updateModes = (updater: (modes: TacticalGameMode[]) => TacticalGameMode[]) => {
    setServerErrors([]);
    setCatalog((prev) => ({
      ...prev,
      gameModes: updater(prev.gameModes).map((gm, idx) => ({ ...gm, sortOrder: idx + 1 })),
    }));
  };

  const moveMap = (id: string, dir: -1 | 1) => {
    updateMaps((maps) => {
      const ordered = [...maps].sort((a, b) => a.sortOrder - b.sortOrder);
      const idx = ordered.findIndex((m) => m.id === id);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= ordered.length) return ordered;
      [ordered[idx], ordered[target]] = [ordered[target], ordered[idx]];
      return ordered;
    });
  };

  const moveMode = (id: string, dir: -1 | 1) => {
    updateModes((modes) => {
      const ordered = [...modes].sort((a, b) => a.sortOrder - b.sortOrder);
      const idx = ordered.findIndex((m) => m.id === id);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= ordered.length) return ordered;
      [ordered[idx], ordered[target]] = [ordered[target], ordered[idx]];
      return ordered;
    });
  };

  const handleAddMap = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMapName.trim();
    if (!trimmed) {
      toast.error("Skriv inn navn på det nye mapet.");
      return;
    }
    const existingIds = new Set(catalog.maps.map((m) => m.id));
    const newId = buildSlugId("map", trimmed, existingIds);
    const validModes = newMapModeIds.filter((id) => catalog.gameModes.some((gm) => gm.id === id));

    updateMaps((maps) => [
      ...maps.sort((a, b) => a.sortOrder - b.sortOrder),
      {
        id: newId,
        name: trimmed,
        isActive: true,
        isDefault: maps.every((m) => !m.isActive),
        sortOrder: maps.length + 1,
        supportedModeIds:
          validModes.length > 0
            ? validModes
            : catalog.gameModes.filter((gm) => gm.isActive).map((gm) => gm.id),
      },
    ]);
    setNewMapName("");
    toast.success(`La til mapet «${trimmed}» (husk å lagre katalog)`);
  };

  const handleAddMode = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newModeName.trim();
    if (!trimmed) {
      toast.error("Skriv inn navn på game moden.");
      return;
    }
    const existingIds = new Set(catalog.gameModes.map((m) => m.id));
    const newId = buildSlugId("mode", trimmed, existingIds);
    const cleanCode = (newModeCode.trim() || trimmed.slice(0, 4)).toUpperCase().slice(0, 12);

    updateModes((modes) => [
      ...modes.sort((a, b) => a.sortOrder - b.sortOrder),
      {
        id: newId,
        code: cleanCode,
        name: trimmed,
        category: newModeCategory,
        isActive: true,
        requiresEqualTeamSizes: newModeEqualTeams,
        sortOrder: modes.length + 1,
      },
    ]);
    setNewModeName("");
    setNewModeCode("");
    setNewModeCategory("competitive");
    setNewModeEqualTeams(false);
    toast.success(`La til «${trimmed}» (husk å lagre katalog)`);
  };

  const handleSave = async () => {
    setServerErrors([]);
    if (!validation.valid) {
      toast.error(validation.errors[0] || "Rett valideringsfeil før lagring.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/tactical-catalog", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalog }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errs = Array.isArray(data.errors)
          ? data.errors
          : [data.error || "Kunne ikke lagre Tactical Arena-katalogen."];
        setServerErrors(errs);
        toast.error(errs[0]);
        return;
      }

      const persisted = normalizeTacticalCatalog(data.catalog);
      setCatalog(persisted);
      setSavedSnapshot(JSON.stringify(persisted));
      toast.success("Tactical Arena-katalogen er lagret og klar i Session Planner");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Nettverksfeil ved lagring.";
      setServerErrors([msg]);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleResetUnsaved = () => {
    if (!savedSnapshot) return;
    setCatalog(normalizeTacticalCatalog(JSON.parse(savedSnapshot)));
    setServerErrors([]);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-7 h-7 animate-spin text-zinc-300" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="apple-surface rounded-2xl p-6 space-y-3">
        <p className="text-sm text-red-300">{loadError}</p>
        <button
          type="button"
          onClick={loadCatalog}
          className="apple-press px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer"
        >
          Prøv igjen
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-light text-white">Tactical Arena-katalog</h2>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white/[0.06] text-zinc-400">
              v{catalog.version}
            </span>
            {isDirty && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300">
                Ulagrede endringer
              </span>
            )}
          </div>
          <p className="text-zinc-400 text-xs sm:text-sm mt-1">
            Styr hvilke maps og game modes som er tilgjengelige i Session Planner. Endringer gjelder umiddelbart.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          {isDirty && (
            <button
              type="button"
              onClick={handleResetUnsaved}
              className="apple-press flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-xs sm:text-sm font-medium cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Tilbakestill</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !validation.valid}
            className="apple-press flex items-center gap-2 bg-white text-black px-4 py-2 rounded-full hover:bg-zinc-200 transition-colors disabled:opacity-45 text-xs sm:text-sm font-semibold cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Lagre katalog</span>
          </button>
        </div>
      </div>

      {/* Info strip */}
      <div className="apple-surface rounded-2xl px-4 py-3 flex items-start gap-3 text-xs text-zinc-300">
        <Info className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-white">Standardregler:</strong> Team Deathmatch (TDM) er standardmodus for turneringer og tillater både jevne og ujevne lag (f.eks. 3v4). Capture the Flag (CTF) krever like store aktive lag i den konkrete kampen. Domination starter inaktiv til arenaen ønsker å bruke den. Samarbeidsmoduser (Co-op Survival) genereres aldri automatisk som lagturnering.
        </p>
      </div>

      {/* Validation errors */}
      {(!validation.valid || serverErrors.length > 0) && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-4 space-y-1 text-xs text-red-200">
          {[...validation.errors, ...serverErrors].map((err, i) => (
            <div key={i}>• {err}</div>
          ))}
        </div>
      )}

      {/* Maps Section */}
      <section className="apple-surface rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapIcon className="w-4 h-4 text-zinc-300" />
            <h3 className="text-base font-medium text-white">Maps ({sortedMaps.length})</h3>
          </div>
          <span className="text-xs text-zinc-400">
            {sortedMaps.filter((m) => m.isActive).length} aktive
          </span>
        </div>

        <div className="space-y-3">
          {sortedMaps.map((mapItem, idx) => (
            <div
              key={mapItem.id}
              className={`apple-surface-raised rounded-2xl p-4 space-y-3 ${
                !mapItem.isActive ? "opacity-65" : ""
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                {/* Sort arrows */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveMap(mapItem.id, -1)}
                    aria-label={`Flytt ${mapItem.name} opp`}
                    className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sortedMaps.length - 1}
                    onClick={() => moveMap(mapItem.id, 1)}
                    aria-label={`Flytt ${mapItem.name} ned`}
                    className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>

                {/* Map name */}
                <div className="flex-1 min-w-0">
                  <input
                    type="text"
                    value={mapItem.name}
                    onChange={(e) =>
                      updateMaps((maps) =>
                        maps.map((m) =>
                          m.id === mapItem.id ? { ...m, name: e.target.value } : m
                        )
                      )
                    }
                    aria-label={`Navn på map ${mapItem.name}`}
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                  />
                </div>

                {/* Controls: Active + Default */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!mapItem.isActive}
                    onClick={() =>
                      updateMaps((maps) =>
                        maps.map((m) => ({
                          ...m,
                          isDefault: m.id === mapItem.id,
                        }))
                      )
                    }
                    className={`apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40 ${
                      mapItem.isDefault
                        ? "bg-white text-black font-semibold"
                        : "bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300"
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" />
                    <span>{mapItem.isDefault ? "Standardmap" : "Sett standard"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateMaps((maps) =>
                        maps.map((m) =>
                          m.id === mapItem.id ? { ...m, isActive: !m.isActive } : m
                        )
                      )
                    }
                    className={`apple-press px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                      mapItem.isActive
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
                        : "bg-white/[0.06] text-zinc-400 border border-white/10"
                    }`}
                  >
                    {mapItem.isActive ? "Aktiv" : "Deaktivert"}
                  </button>
                </div>
              </div>

              {/* Supported Game Modes */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-zinc-400">
                  Støttede game modes på dette mapet:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sortedModes.map((mode) => {
                    const checked = mapItem.supportedModeIds.includes(mode.id);
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          updateMaps((maps) =>
                            maps.map((m) => {
                              if (m.id !== mapItem.id) return m;
                              const nextIds = checked
                                ? m.supportedModeIds.filter((id) => id !== mode.id)
                                : [...m.supportedModeIds, mode.id];
                              return { ...m, supportedModeIds: nextIds };
                            })
                          )
                        }
                        className={`apple-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition-colors ${
                          checked
                            ? "bg-white/[0.14] text-white border border-white/25 font-medium"
                            : "bg-black/30 text-zinc-400 border border-white/[0.07] hover:text-zinc-200"
                        }`}
                      >
                        {checked && <Check className="w-3 h-3 text-emerald-300" />}
                        <span>{mode.code}</span>
                        <span className="text-zinc-400 hidden sm:inline">· {mode.name}</span>
                        {!mode.isActive && (
                          <span className="text-[10px] text-zinc-500">(inaktiv)</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Add new map */}
        <form
          onSubmit={handleAddMap}
          className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 space-y-3"
        >
          <div className="text-xs font-medium text-zinc-300">+ Legg til nytt map</div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={newMapName}
              onChange={(e) => setNewMapName(e.target.value)}
              placeholder="F.eks. Space Station"
              className="flex-1 px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
            />
            <button
              type="submit"
              className="apple-press inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-white text-xs sm:text-sm font-medium cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Legg til map</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-500 mr-1">Moduser:</span>
            {sortedModes.map((mode) => {
              const selected = newMapModeIds.includes(mode.id);
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() =>
                    setNewMapModeIds((prev) =>
                      prev.includes(mode.id)
                        ? prev.filter((id) => id !== mode.id)
                        : [...prev, mode.id]
                    )
                  }
                  className={`apple-press px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                    selected
                      ? "bg-white/[0.14] text-white border border-white/25"
                      : "bg-black/40 text-zinc-400 border border-white/[0.07]"
                  }`}
                >
                  {mode.code}
                </button>
              );
            })}
          </div>
        </form>
      </section>

      {/* Game Modes Section */}
      <section className="apple-surface rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-zinc-300" />
            <h3 className="text-base font-medium text-white">Game Modes ({sortedModes.length})</h3>
          </div>
          <span className="text-xs text-zinc-400">
            {sortedModes.filter((m) => m.isActive).length} aktive
          </span>
        </div>

        <div className="space-y-3">
          {sortedModes.map((mode, idx) => (
            <div
              key={mode.id}
              className={`apple-surface-raised rounded-2xl p-4 space-y-3 ${
                !mode.isActive ? "opacity-70" : ""
              }`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveMode(mode.id, -1)}
                    aria-label={`Flytt ${mode.name} opp`}
                    className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === sortedModes.length - 1}
                    onClick={() => moveMode(mode.id, 1)}
                    aria-label={`Flytt ${mode.name} ned`}
                    className="apple-press p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_165px] gap-2.5 flex-1">
                  <input
                    type="text"
                    value={mode.name}
                    onChange={(e) =>
                      updateModes((modes) =>
                        modes.map((m) =>
                          m.id === mode.id ? { ...m, name: e.target.value } : m
                        )
                      )
                    }
                    aria-label={`Navn på modus ${mode.name}`}
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                  />
                  <input
                    type="text"
                    value={mode.code}
                    maxLength={12}
                    onChange={(e) =>
                      updateModes((modes) =>
                        modes.map((m) =>
                          m.id === mode.id
                            ? { ...m, code: e.target.value.toUpperCase() }
                            : m
                        )
                      )
                    }
                    aria-label={`Kortkode for ${mode.name}`}
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm font-mono text-white focus:outline-none focus:border-white/35"
                  />
                  <select
                    value={mode.category}
                    onChange={(e) =>
                      updateModes((modes) =>
                        modes.map((m) =>
                          m.id === mode.id
                            ? { ...m, category: e.target.value as GameModeCategory }
                            : m
                        )
                      )
                    }
                    aria-label={`Kategori for ${mode.name}`}
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
                  >
                    <option value="competitive">Konkurranse</option>
                    <option value="cooperative">Samarbeid (Co-op)</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      updateModes((modes) =>
                        modes.map((m) =>
                          m.id === mode.id
                            ? { ...m, requiresEqualTeamSizes: !m.requiresEqualTeamSizes }
                            : m
                        )
                      )
                    }
                    className={`apple-press px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer border ${
                      mode.requiresEqualTeamSizes
                        ? "bg-amber-500/15 text-amber-200 border-amber-500/30"
                        : "bg-white/[0.06] text-zinc-300 border-white/10"
                    }`}
                  >
                    Krever like store lag: {mode.requiresEqualTeamSizes ? "På" : "Av"}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateModes((modes) =>
                        modes.map((m) =>
                          m.id === mode.id ? { ...m, isActive: !m.isActive } : m
                        )
                      )
                    }
                    className={`apple-press px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                      mode.isActive
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25"
                        : "bg-white/[0.06] text-zinc-400 border border-white/10"
                    }`}
                  >
                    {mode.isActive ? "Aktiv" : "Deaktivert"}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Add new mode */}
        <form
          onSubmit={handleAddMode}
          className="rounded-2xl bg-black/35 border border-white/[0.08] p-4 space-y-3"
        >
          <div className="text-xs font-medium text-zinc-300">+ Legg til ny game mode</div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_165px_auto] gap-2.5">
            <input
              type="text"
              value={newModeName}
              onChange={(e) => setNewModeName(e.target.value)}
              placeholder="F.eks. King of the Hill"
              className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
            />
            <input
              type="text"
              value={newModeCode}
              maxLength={12}
              onChange={(e) => setNewModeCode(e.target.value.toUpperCase())}
              placeholder="KODE"
              className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/35"
            />
            <select
              value={newModeCategory}
              onChange={(e) => setNewModeCategory(e.target.value as GameModeCategory)}
              className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-base sm:text-sm text-white focus:outline-none focus:border-white/35"
            >
              <option value="competitive">Konkurranse</option>
              <option value="cooperative">Samarbeid (Co-op)</option>
            </select>
            <button
              type="submit"
              className="apple-press inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-white text-xs sm:text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Legg til</span>
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={newModeEqualTeams}
              onChange={(e) => setNewModeEqualTeams(e.target.checked)}
              className="rounded border-white/20 bg-black/60"
            />
            <span>Krever like store lag (like mange aktive spillere per lag)</span>
          </label>
        </form>
      </section>
    </div>
  );
}
