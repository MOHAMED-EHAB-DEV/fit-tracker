"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Calendar } from "@/components/ui/Calendar";
import { Popover } from "@/components/ui/Popover";
import { addDays, formatDateString } from "@/lib/time";
import { cn } from "@/lib/utils";

const STEP =
  "grid h-9 w-9 shrink-0 place-items-center rounded-chip text-ink-2 transition-colors hover:bg-elevated hover:text-ink disabled:pointer-events-none disabled:opacity-30 cursor-pointer";
/** The plain variant: 44px targets with a 20px chevron, no bar around them. */
const STEP_PLAIN =
  "grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition-colors hover:bg-elevated hover:text-ink disabled:pointer-events-none disabled:opacity-40 cursor-pointer";

export interface DateStepperProps {
  /** "YYYY-MM-DD" shown. */
  value: string;
  /** The user's today. */
  today: string;
  onChange: (date: string) => void;
  /** Earliest day that can be chosen. */
  min?: string;
  /** Latest day that can be chosen; null for no limit (planning ahead). Defaults to today. */
  max?: string | null;
  /** 6 = Saturday, 0 = Sunday, 1 = Monday. */
  weekStartsOn?: 0 | 1 | 6;
  /** Days marked with a dot in the calendar. */
  indicatorDates?: string[] | Set<string> | Record<string, unknown>;
  indicatorLabel?: string;
  /** Accessible name of the control ("Choose a day"). */
  label?: string;
  /** A load is running: the bar dims. */
  busy?: boolean;
  /** "card" (default) sits in an outlined bar; "plain" has no outline, for a stepper right under the page header. */
  variant?: "card" | "plain";
  className?: string;
}

/**
 * Previous day · the date (opens a calendar) · next day, in one 44px bar.
 * "Today", "Yesterday" or "Tomorrow" sits next to the date.
 */
export function DateStepper({
  value,
  today,
  onChange,
  min = "2000-01-01",
  max,
  weekStartsOn = 6,
  indicatorDates,
  indicatorLabel,
  label = "Choose a day",
  busy = false,
  variant = "card",
  className,
}: DateStepperProps) {
  const plain = variant === "plain";
  const step = plain ? STEP_PLAIN : STEP;
  const chevron = plain ? "h-5 w-5 rtl:rotate-180" : "h-4 w-4 rtl:rotate-180";
  const limit = max === undefined ? today : max;
  const relative =
    value === today ? "Today" : value === addDays(today, -1) ? "Yesterday" : value === addDays(today, 1) ? "Tomorrow" : null;
  const previous = addDays(value, -1);
  const next = addDays(value, 1);

  return (
    <nav
      aria-label={label}
      aria-busy={busy || undefined}
      className={cn(
        "flex h-11 items-center justify-between gap-1 transition-opacity",
        plain ? "-mx-2" : "rounded-control border border-line bg-surface px-1",
        busy && "opacity-70",
        className
      )}
    >
      <button
        type="button"
        onClick={() => onChange(previous)}
        disabled={value <= min}
        aria-label={`Previous day, ${formatDateString(previous)}`}
        className={step}
      >
        <ChevronLeft className={chevron} aria-hidden="true" />
      </button>

      <Popover
        label="Pick a day"
        align="center"
        className="p-3"
        triggerLabel={`${formatDateString(value, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}. Pick another day`}
        triggerClassName={cn(
          "flex min-w-0 items-center gap-1.5 rounded-chip px-2 font-semibold text-ink transition-colors hover:bg-elevated",
          plain ? "min-h-11 text-section" : "min-h-9 text-sm"
        )}
        trigger={
          <>
            <span className="truncate">{formatDateString(value)}</span>
            {relative && (
              <span
                className={cn(
                  "font-medium",
                  plain ? "text-[13px]" : "text-xs",
                  relative === "Today" ? "text-accent" : plain ? "text-ink-2" : "text-ink-3"
                )}
              >
                {relative}
              </span>
            )}
          </>
        }
      >
        {({ close }) => (
          <Calendar
            value={value}
            onChange={(date) => {
              close();
              onChange(date);
            }}
            minDate={min}
            maxDate={limit ?? undefined}
            today={today}
            weekStartsOn={weekStartsOn}
            indicatorDates={indicatorDates}
            indicatorLabel={indicatorLabel}
            showTodayShortcut={value !== today}
          />
        )}
      </Popover>

      <button
        type="button"
        onClick={() => onChange(next)}
        disabled={limit !== null && value >= limit}
        aria-label={`Next day, ${formatDateString(next)}`}
        className={step}
      >
        <ChevronRight className={chevron} aria-hidden="true" />
      </button>
    </nav>
  );
}

export default DateStepper;
