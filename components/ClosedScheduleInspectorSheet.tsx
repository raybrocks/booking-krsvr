"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion, PanInfo } from "motion/react";
import { X, Lock, Loader2, ArrowRight, Trash2, Check } from "lucide-react";
import type { ClosedScheduleItem } from "@/lib/closed-schedule";

const QUICK_REASON_CHIPS = [
  "Privat bursdagsfeiring",
  "Privat arrangement",
  "Julaften",
  "Helligdag",
  "Ferie",
  "Vedlikehold",
  "Stengt / bemanning",
];

interface ClosedScheduleInspectorSheetProps {
  item: ClosedScheduleItem | null;
  onClose: () => void;
  onSaveReason: (item: ClosedScheduleItem, reason: string) => Promise<boolean>;
  onOpenSettings: () => void;
}

export default function ClosedScheduleInspectorSheet(props: ClosedScheduleInspectorSheetProps) {
  return (
    <AnimatePresence>
      {props.item && (
        <ClosedScheduleInspectorContent
          key={`${props.item.id}-${props.item.reason}`}
          {...props}
          item={props.item}
        />
      )}
    </AnimatePresence>
  );
}

function ClosedScheduleInspectorContent({
  item,
  onClose,
  onSaveReason,
  onOpenSettings,
}: Omit<ClosedScheduleInspectorSheetProps, "item"> & { item: ClosedScheduleItem }) {
  const shouldReduceMotion = useReducedMotion();
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [reasonDraft, setReasonDraft] = useState(() => item.reason || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  const handleMobileDragEnd = (_: any, info: PanInfo) => {
    if (info.velocity.y > 420 || info.offset.y > 110) {
      onClose();
    }
  };

  const trimmedDraft = reasonDraft.trim();
  const isDirty = trimmedDraft !== (item.reason || "").trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty || saving) return;
    setSaving(true);
    await onSaveReason(item, trimmedDraft);
    setSaving(false);
  };

  const handleClear = async () => {
    if (!item.reason || saving) return;
    setSaving(true);
    await onSaveReason(item, "");
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end items-end md:items-stretch">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
      />

      {/* Inspector Drawer (desktop right) / Bottom Sheet (mobile) */}
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={`Årsak for stengt booking (${item.spanDescription})`}
        initial={
          shouldReduceMotion
            ? { opacity: 0 }
            : isMobileViewport
            ? { opacity: 0, y: 48 }
            : { opacity: 0, x: 48 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1 }
            : { opacity: 1, x: 0, y: 0 }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0 }
            : isMobileViewport
            ? { opacity: 0, y: 48 }
            : { opacity: 0, x: 48 }
        }
        transition={{ type: "spring", bounce: 0, duration: 0.34 }}
        drag={!shouldReduceMotion && isMobileViewport ? "y" : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.45 }}
        onDragEnd={isMobileViewport ? handleMobileDragEnd : undefined}
        className="relative z-10 w-full md:w-[440px] md:h-full max-h-[90vh] md:max-h-full bg-[#111114] border-t md:border-t-0 md:border-l border-white/10 rounded-t-3xl md:rounded-none shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Mobile Drag Grabber */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0 cursor-grab active:cursor-grabbing">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Translucent Sticky Header */}
        <div className="apple-chrome px-5 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-xs font-medium text-red-200/80 tabular-nums">
              {item.spanDescription}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <h2 className="apple-display text-xl font-semibold text-white inline-flex items-center gap-2">
                <Lock className="w-4 h-4 text-red-300 shrink-0" />
                <span>{item.title}</span>
              </h2>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-red-500/20 text-red-200 tabular-nums">
                {item.metaLine}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Lukk detaljer"
            className="apple-press p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-zinc-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-5 space-y-5 text-sm">
          {item.kind === "closed_slots" && item.slotTimes.length > 0 && (
            <section className="space-y-2">
              <div className="text-xs font-medium text-zinc-400">Sperrede tidspunkter</div>
              <div className="flex flex-wrap gap-1.5">
                {item.slotTimes.map((timeStr) => (
                  <span
                    key={timeStr}
                    className="px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/25 text-xs font-medium text-red-200 tabular-nums"
                  >
                    {timeStr}
                  </span>
                ))}
              </div>
            </section>
          )}

          {item.kind === "closed_days" && item.dayCount > 1 && (
            <div className="rounded-xl bg-white/[0.04] border border-white/[0.08] px-3.5 py-2.5 text-xs text-zinc-300">
              Årsaken lagres samlet for alle <span className="font-semibold text-white">{item.dayCount}</span> dagene i denne perioden ({item.startDate} – {item.endDate}).
            </div>
          )}

          {/* Quick preset chips */}
          <section className="space-y-2">
            <div className="text-xs font-medium text-zinc-400">Hurtigvalg</div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASON_CHIPS.map((chip) => {
                const isActive = trimmedDraft.toLowerCase() === chip.toLowerCase();
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setReasonDraft(chip)}
                    className={`apple-press px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                      isActive
                        ? "bg-[#9C39FF]/20 border-[#9C39FF]/60 text-white"
                        : "bg-white/[0.04] border-white/[0.08] text-zinc-300 hover:text-white hover:bg-white/[0.08]"
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Comment input */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="closed-reason-textarea" className="text-xs font-medium text-zinc-400">
                Årsakskommentar (vises kun internt i admin)
              </label>
              <span className="text-[11px] text-zinc-500 tabular-nums">
                {reasonDraft.length}/240
              </span>
            </div>
            <textarea
              id="closed-reason-textarea"
              value={reasonDraft}
              onChange={(e) => setReasonDraft(e.target.value)}
              rows={3}
              maxLength={240}
              placeholder="F.eks. Privat bursdagsfeiring på huset eller Julaften"
              className="w-full rounded-xl bg-zinc-950/90 border border-white/10 px-3.5 py-2.5 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#9C39FF]"
            />
          </section>

          {/* Save / Clear actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!isDirty || saving}
              className="apple-press inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#9C39FF] hover:bg-[#8a2be2] text-white text-sm font-medium disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>Lagre årsak</span>
            </button>

            {item.reason && (
              <button
                type="button"
                onClick={handleClear}
                disabled={saving}
                className="apple-press inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-red-500/20 text-zinc-300 hover:text-red-200 text-sm font-medium border border-white/[0.08] transition-colors disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Fjern årsak</span>
              </button>
            )}
          </div>
        </form>

        {/* Footer link to Settings */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-white/[0.02] shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            className="apple-press w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white transition-colors"
          >
            <span>Administrer åpningstider og sperrede økter i Innstillinger</span>
            <ArrowRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          </button>
        </div>
      </motion.aside>
    </div>
  );
}
