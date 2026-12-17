"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import {
  DURATION_DELTA_STEPS,
  MAX_BOOKING_DURATION_MINUTES,
  MIN_BOOKING_DURATION_MINUTES,
  clampBookingDuration,
  formatBookingTimeRange,
} from "@/lib/booking-duration";

interface DurationPickerProps {
  value: number;
  onChange: (nextMinutes: number) => void;
  startTime?: string;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * Reusable monochrome duration selector with quick minute adjustments (-30 to +90),
 * free integer input (15–720 min, >= 16px on mobile), and live end-time preview.
 */
export default function DurationPicker({
  value,
  onChange,
  startTime,
  disabled = false,
  compact = false,
}: DurationPickerProps) {
  const safeValue = clampBookingDuration(value);
  const [rawInput, setRawInput] = useState(() => String(safeValue));

  useEffect(() => {
    setRawInput(String(safeValue));
  }, [safeValue]);

  const applyDelta = (delta: number) => {
    const next = clampBookingDuration(safeValue + delta);
    setRawInput(String(next));
    onChange(next);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const text = e.target.value;
    setRawInput(text);
    const parsed = Number(text);
    if (
      text.trim() !== "" &&
      Number.isInteger(parsed) &&
      parsed >= MIN_BOOKING_DURATION_MINUTES &&
      parsed <= MAX_BOOKING_DURATION_MINUTES
    ) {
      onChange(parsed);
    }
  };

  const handleInputBlur = () => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      setRawInput(String(safeValue));
      return;
    }
    const parsed = Number(trimmed);
    const clamped = clampBookingDuration(Number.isFinite(parsed) ? parsed : safeValue);
    setRawInput(String(clamped));
    if (clamped !== safeValue) {
      onChange(clamped);
    }
  };

  const timeRangePreview = startTime ? formatBookingTimeRange(startTime, safeValue) : "";

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3"}>
      {/* Free numeric input + live time-range preview */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex items-center w-32 shrink-0">
          <input
            type="number"
            inputMode="numeric"
            min={MIN_BOOKING_DURATION_MINUTES}
            max={MAX_BOOKING_DURATION_MINUTES}
            step={5}
            disabled={disabled}
            value={rawInput}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            aria-label="Varighet i minutter"
            className="w-full h-10 pl-3 pr-10 rounded-xl bg-black/60 border border-white/12 text-base sm:text-sm font-semibold text-white tabular-nums focus:outline-none focus:border-white/35 disabled:opacity-40"
          />
          <span className="pointer-events-none absolute right-3 text-xs text-zinc-400">
            min
          </span>
        </div>

        {timeRangePreview ? (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.05] border border-white/[0.08] text-xs text-zinc-200 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <span>{timeRangePreview}</span>
            <span className="text-zinc-500">·</span>
            <span className="text-zinc-300 font-medium">{safeValue} min</span>
          </div>
        ) : (
          <span className="text-xs text-zinc-400 tabular-nums">
            {MIN_BOOKING_DURATION_MINUTES}–{MAX_BOOKING_DURATION_MINUTES} min
          </span>
        )}
      </div>

      {/* Quick delta step buttons */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {DURATION_DELTA_STEPS.map((delta) => {
          const isNegative = delta < 0;
          const isStepDisabled =
            disabled ||
            (isNegative && safeValue <= MIN_BOOKING_DURATION_MINUTES) ||
            (!isNegative && safeValue >= MAX_BOOKING_DURATION_MINUTES);
          const label = delta > 0 ? `+${delta}m` : `${delta}m`;

          return (
            <button
              key={delta}
              type="button"
              disabled={isStepDisabled}
              onClick={() => applyDelta(delta)}
              className="apple-press h-9 sm:h-8 px-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.06] text-xs font-medium text-zinc-200 tabular-nums disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
