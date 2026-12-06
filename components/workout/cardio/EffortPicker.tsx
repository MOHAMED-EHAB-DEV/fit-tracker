"use client";

import React, { useId } from "react";
import { EFFORT_CHOICES, EFFORT_SCALE_HINT, describeEffort } from "@/lib/training/effort";
import { cn } from "@/lib/utils";

export interface EffortPickerProps {
  value: number | null;
  /** Tapping the chosen value again clears it. */
  onChange: (value: number | null) => void;
  label?: string;
  disabled?: boolean;
  /** Smaller chips, for the set popover. */
  compact?: boolean;
  className?: string;
  /** The label's look where the picker sits among other small labels (the set popover). */
  labelClassName?: string;
}

/**
 * Effort 1 to 10 for cardio, with words: ten chips in two rows of five and a
 * line that names the choice ("6 · Moderate · zone 3 (Tempo)").
 */
export function EffortPicker({
  value,
  onChange,
  label = "Effort (optional)",
  disabled = false,
  compact = false,
  className,
  labelClassName = "mb-1.5 text-[13px] font-medium text-ink-2",
}: EffortPickerProps) {
  const hintId = useId();
  return (
    <div className={className}>
      <p className={labelClassName}>{label}</p>
      <div role="group" aria-label={label} aria-describedby={hintId} className="grid grid-cols-5 gap-1.5">
        {EFFORT_CHOICES.map((choice) => (
          <button
            key={choice}
            type="button"
            disabled={disabled}
            aria-pressed={value === choice}
            onClick={() => onChange(value === choice ? null : choice)}
            className={cn(
              "rounded-chip border font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-50",
              compact ? "h-9 text-[13px]" : "h-11 text-section",
              value === choice ? "border-ink bg-ink text-ink-inverse" : "border-line bg-elevated text-ink hover:border-line-strong"
            )}
          >
            {choice}
          </button>
        ))}
      </div>
      <p id={hintId} className="mt-1.5 text-[13px] leading-[18px] text-ink-3" aria-live="polite">
        {value != null ? describeEffort(value) : EFFORT_SCALE_HINT}
      </p>
    </div>
  );
}

export default EffortPicker;
