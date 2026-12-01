import React from "react";
import Link from "next/link";
import { ProgressTrack } from "@/components/ui/ProgressTrack";
import { METRIC_ROW, MetricLine, NUMBER, PlainValue, RowBar } from "@/components/ui/Metric";
import { goalProgress } from "@/lib/dashboard/metrics";
import { cn } from "@/lib/utils";

/** One macro in the ledger: eaten today against its target (null: no target). */
export interface LedgerMacro {
  key: string;
  label: string;
  value: number;
  target: number | null;
}

export interface FuelLedgerProps {
  caloriesIn: number;
  targetCalories: number | null;
  /** Today shows protein; Eat shows protein, carbs, fat and fibre. */
  macros: LedgerMacro[];
  /** "rows" (Today): one row each. "grid" (Eat): two by two. */
  macroLayout?: "rows" | "grid";
  /** Rows under the macros (water, steps, meals), each a ledger row. */
  children?: React.ReactNode;
  /** "today", "yesterday" or another day's label ("Sat, Nov 21"). */
  dayLabel?: string;
  className?: string;
}

export { NUMBER, PlainValue, MetricLine, RowBar } from "@/components/ui/Metric";

/** A ledger row: 52px, label on the left, value on the right. */
export const LEDGER_ROW = METRIC_ROW;

function nothingLogged(dayLabel: string): string {
  if (dayLabel === "today") return "Nothing logged yet today";
  if (dayLabel === "yesterday") return "Nothing logged yesterday";
  return `Nothing logged on ${dayLabel}`;
}

function macroValue(macro: LedgerMacro) {
  const hasTarget = macro.target !== null && macro.target > 0;
  return (
    <PlainValue
      value={Math.round(macro.value).toLocaleString()}
      goal={hasTarget ? Math.round(macro.target as number).toLocaleString() : undefined}
      unit="g"
    />
  );
}

/**
 * The day's fuel as one card of rows: calories left (or over) with the eaten
 * of target caption, then the macros (rows on Today, two by two on Eat), then
 * any further rows (water, steps, meals). Shared by Today and Eat.
 */
export function FuelLedger({
  caloriesIn,
  targetCalories,
  macros,
  macroLayout = "rows",
  children,
  dayLabel = "today",
  className,
}: FuelLedgerProps) {
  const calories = goalProgress(caloriesIn, targetCalories);
  const hasTarget = calories.percent !== null && targetCalories !== null;
  const eaten = Math.round(caloriesIn);

  return (
    <section
      aria-label={`Calories and macros ${dayLabel}`}
      className={cn("divide-y divide-line overflow-hidden rounded-card border border-line bg-surface", className)}
    >
      <div className="flex flex-col gap-2.5 p-4">
        {hasTarget ? (
          <>
            <p className="min-w-0">
              <span
                className={cn(
                  NUMBER,
                  "text-[36px] leading-10 font-medium tracking-[-0.03em]",
                  calories.isOver ? "text-warn" : "text-ink"
                )}
              >
                {(calories.isOver ? calories.overBy : calories.remaining).toLocaleString()}
              </span>
              <span className="ms-1.5 text-section text-ink-2">{calories.isOver ? "kcal over" : "kcal left"}</span>
            </p>
            <ProgressTrack
              value={caloriesIn}
              max={targetCalories}
              label={`Calories eaten ${dayLabel}: ${eaten} of ${targetCalories}`}
            />
            <p className="text-[13px] leading-[18px] text-ink-2">
              {eaten > 0 ? (
                <>
                  <span className={NUMBER}>{eaten.toLocaleString()}</span> eaten of{" "}
                  <span className={NUMBER}>{targetCalories.toLocaleString()}</span>
                </>
              ) : (
                nothingLogged(dayLabel)
              )}
            </p>
          </>
        ) : (
          <div className="flex items-baseline justify-between gap-3">
            <p>
              <span className={cn(NUMBER, "text-[36px] leading-10 font-medium tracking-[-0.03em] text-ink")}>
                {eaten.toLocaleString()}
              </span>
              <span className="ms-1.5 text-section text-ink-2">kcal eaten</span>
            </p>
            <Link
              href="/settings"
              className="text-[13px] font-medium text-ink-2 underline underline-offset-2 hover:text-ink"
            >
              Set a calorie target
            </Link>
          </div>
        )}
      </div>

      {macroLayout === "grid" ? (
        <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 px-4 pt-3 pb-3.5">
          {macros.map((macro) => (
            <div key={macro.key} className="flex min-w-0 flex-col gap-1.5">
              <MetricLine label={macro.label} labelClassName="text-sm" value={macroValue(macro)} />
              <RowBar value={macro.value} max={macro.target} />
            </div>
          ))}
        </div>
      ) : (
        macros.map((macro) => (
          <div key={macro.key} className={LEDGER_ROW}>
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <MetricLine label={macro.label} value={macroValue(macro)} />
              <RowBar value={macro.value} max={macro.target} />
            </span>
          </div>
        ))
      )}

      {children}
    </section>
  );
}

export default FuelLedger;
