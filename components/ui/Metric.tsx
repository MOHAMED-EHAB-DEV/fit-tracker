import React from "react";
import { ProgressTrack } from "@/components/ui/ProgressTrack";
import { cn } from "@/lib/utils";

/*
 * The value vocabulary of the simplified screens (docs/design/SIMPLIFY.md):
 * a metric is one row, label left and value right, with an optional plain
 * 4px bar under it. Mono only for the number in a value.
 */

export const NUMBER = "font-mono tabular-nums";

/** A 52px row: label on the left, value or control on the right. */
export const METRIC_ROW = "flex min-h-13 w-full items-center justify-between gap-3 px-4 py-1.5";

/** Text roles of the simplified screens. */
export const ROW_LABEL = "text-section font-medium text-ink";
export const META = "text-[13px] leading-[18px] text-ink-2";
export const HINT = "text-[13px] leading-[18px] text-ink-3";
export const HERO_NUMBER = "font-mono tabular-nums text-[36px] leading-10 font-medium tracking-[-0.03em]";
export const HERO_UNIT = "ms-1.5 text-section text-ink-2";
/** A quiet text action (no box), e.g. what a dashed "add" row becomes. */
export const QUIET_ACTION =
  "inline-flex min-h-11 items-center justify-center gap-1 px-1 text-sm font-medium text-ink-2 transition-colors hover:text-ink disabled:opacity-50 cursor-pointer";

/** "92 of 164 g": the number in mono ink, the rest quiet sans. */
export function PlainValue({
  value,
  goal,
  unit,
  tone = "ink",
  className,
}: {
  value: React.ReactNode;
  goal?: React.ReactNode;
  unit?: string;
  tone?: "ink" | "warn" | "ok" | "danger";
  className?: string;
}) {
  return (
    <span className={cn("whitespace-nowrap text-sm text-ink-2", className)}>
      <span
        className={cn(
          NUMBER,
          "text-section font-medium",
          tone === "warn" ? "text-warn" : tone === "ok" ? "text-ok" : tone === "danger" ? "text-danger" : "text-ink"
        )}
      >
        {value}
      </span>
      {goal !== undefined && goal !== null ? ` of ${goal}` : ""}
      {unit ? ` ${unit}` : ""}
    </span>
  );
}

/** Label on the left, value on the right (spans only, so it can sit inside a button). */
export function MetricLine({
  label,
  value,
  labelClassName,
}: {
  label: React.ReactNode;
  value?: React.ReactNode;
  labelClassName?: string;
}) {
  return (
    <span className="flex min-w-0 items-baseline justify-between gap-3">
      <span className={cn("truncate", ROW_LABEL, labelClassName)}>{label}</span>
      {/* A space for screen readers ("Meals 3 logged"); flex layout does not show it. */}
      {value ? " " : null}
      {value}
    </span>
  );
}

/** The 4px bar under a row's value: no ticks, and only once something is logged. */
export function RowBar({ value, max }: { value: number; max: number | null }) {
  if (max === null || max <= 0 || value <= 0) return null;
  return <ProgressTrack value={value} max={max} size="sm" ticks={false} />;
}
