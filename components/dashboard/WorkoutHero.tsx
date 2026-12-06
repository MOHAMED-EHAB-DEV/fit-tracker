"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check, Play } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Surface } from "@/components/ui/Surface";
import { StartWorkoutSheet, type PickerRoutine } from "@/components/workout/StartWorkoutSheet";
import { useStartWorkout } from "@/components/workout/useStartWorkout";
import { useElapsed } from "@/hooks/useElapsed";
import { formatDuration } from "@/lib/workouts/calc";
import { pluralize, sessionSummaryParts } from "@/lib/workouts/format";
import { cn } from "@/lib/utils";
import type { SessionSummaryDTO } from "@/lib/workouts/types";

export interface TrainingWeekDay {
  date: string;
  /** One letter ("S"). */
  letter: string;
  /** Full name for screen readers ("Saturday"). */
  name: string;
  isToday: boolean;
  trained: boolean;
  routineName: string | null;
  isRestDay: boolean;
}

export interface WorkoutHeroProps {
  active: SessionSummaryDTO | null;
  /**
   * The planned routine to start next today, with its size when known: the
   * first one not done. With one planned, anything done today ends the plan.
   */
  todayRoutine: { id: string; name: string; exerciseCount: number | null; setCount: number | null } | null;
  /** On a day with two planned sessions: which one `todayRoutine` is (1 or 2). */
  sessionPosition?: 1 | 2 | null;
  /** On a day with two planned sessions: the other one still to do. */
  laterRoutineName?: string | null;
  /** Every routine planned for today, the ones not done first (marked in the picker). */
  plannedRoutineIds: string[];
  isRestDay: boolean;
  /** Workouts finished today, newest first. */
  doneToday: SessionSummaryDTO[];
  week: TrainingWeekDay[];
  /** Every routine, so any of them can be started today whatever the plan says. */
  routines: PickerRoutine[];
  /** Today in the user's zone ("YYYY-MM-DD"). */
  today: string;
}

const TITLE = "truncate text-lg font-semibold tracking-[-0.015em] text-ink";
const SUB = "text-sm text-ink-2";
const LABEL = "text-[13px] leading-[18px] font-medium text-ink-2";
/** A quiet text action under the primary button. */
const QUIET = "flex min-h-11 w-full items-center justify-center px-1 text-sm font-medium text-ink-2 transition-colors hover:text-ink disabled:opacity-50 cursor-pointer";

/** Shown when this week has a trained day or any planned day (a routine or a rest day). */
export function hasWeekActivity(week: TrainingWeekDay[]): boolean {
  return week.some((day) => day.trained || Boolean(day.routineName) || day.isRestDay);
}

function WeekStrip({ week }: { week: TrainingWeekDay[] }) {
  return (
    <ol className="mb-3 grid grid-cols-7 gap-1.5 border-b border-line pb-3" aria-label="This week">
      {week.map((day) => (
        <li
          key={day.date}
          className={cn(
            "flex flex-col items-center gap-[5px] text-[13px] leading-[18px]",
            day.isToday ? "font-semibold text-ink" : "text-ink-3"
          )}
        >
          <span aria-hidden="true">{day.letter}</span>
          <span
            aria-hidden="true"
            className={cn("h-1 w-[18px] rounded-[2px]", day.trained ? "bg-ink" : day.isToday ? "bg-accent" : "bg-elevated")}
          />
          <span className="sr-only">
            {day.name}
            {day.isToday ? " (today)" : ""}:{" "}
            {day.trained ? "trained" : day.routineName ? `planned, ${day.routineName}` : day.isRestDay ? "rest day" : "nothing planned"}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Today's training, adapted to the day: in progress (Resume), planned (Start
 * workout), done (summary), rest day, or nothing planned (a compact card).
 * Except while a workout is open, any routine can be started from the picker.
 */
export function WorkoutHero({
  active,
  todayRoutine,
  sessionPosition = null,
  laterRoutineName = null,
  plannedRoutineIds,
  isRestDay,
  doneToday,
  week,
  routines,
  today,
}: WorkoutHeroProps) {
  const starter = useStartWorkout(active);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const openPicker = () => setIsPickerOpen(true);
  const elapsed = useElapsed(active && !active.isPastLog ? active.startedAt : null);
  const done = doneToday[0] ?? null;
  const showWeek = hasWeekActivity(week);
  let compact = false;

  let body: React.ReactNode;
  if (active) {
    body = (
      <>
        <p className="mb-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-accent">
          <span className="h-[7px] w-[7px] rounded-full bg-accent animate-live" aria-hidden="true" />
          {active.isPastLog ? (
            "Unfinished workout log"
          ) : (
            <>
              In progress ·{" "}
              <span className="font-mono tabular-nums" suppressHydrationWarning>
                {formatDuration(elapsed)}
              </span>
            </>
          )}
        </p>
        <h2 className={TITLE}>{active.name}</h2>
        <p className={cn(SUB, "mt-0.5 mb-3.5")}>
          {active.totals.completedSets} of {pluralize(active.totals.totalSets, "set")} logged
        </p>
        <Button
          size="xl"
          fullWidth
          startContent={<Play className="h-4 w-4" />}
          isLoading={starter.isNavigating}
          onClick={() => starter.open(active.id)}
        >
          Resume
        </Button>
      </>
    );
  } else if (todayRoutine) {
    const size = [
      todayRoutine.exerciseCount !== null ? pluralize(todayRoutine.exerciseCount, "exercise") : null,
      todayRoutine.setCount !== null ? pluralize(todayRoutine.setCount, "set") : null,
    ].filter(Boolean);
    body = (
      <>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={TITLE}>{todayRoutine.name}</h2>
          <span className={cn(LABEL, "shrink-0")}>{sessionPosition ? `Session ${sessionPosition} of 2` : "Scheduled"}</span>
        </div>
        <p className={cn(SUB, "mt-0.5", laterRoutineName ? "truncate" : "mb-3.5")}>
          {size.length > 0 ? size.join(" · ") : "Planned for today"}
        </p>
        {laterRoutineName && <p className={cn(SUB, "mb-3.5 truncate")}>Then {laterRoutineName}</p>}
        <Button
          size="xl"
          fullWidth
          isLoading={starter.busyKey === "today" || (starter.isNavigating && !isPickerOpen)}
          disabled={starter.isBusy}
          onClick={() => void starter.start({ routineId: todayRoutine.id }, "today")}
        >
          Start workout
        </Button>
        <button type="button" className={QUIET} aria-haspopup="dialog" disabled={starter.isBusy} onClick={openPicker}>
          Start a different workout
        </button>
      </>
    );
  } else if (done) {
    body = (
      <>
        <p className={cn(LABEL, "mb-0.5 inline-flex items-center gap-1.5")}>
          <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
          Done today
        </p>
        <h2 className={TITLE}>{done.name}</h2>
        <p className={cn(SUB, "mt-0.5 mb-3.5")}>
          {sessionSummaryParts(done).join(" · ")}
          {done.totals.prCount > 0 && (
            <span className="text-warn"> · {pluralize(done.totals.prCount, "new record")}</span>
          )}
          {doneToday.length > 1 && <span className="text-ink-3"> · {doneToday.length} workouts today</span>}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Link href={`/workouts/history/${done.id}`} className={buttonClasses({ variant: "secondary", size: "comfy" })}>
            View summary
          </Link>
          <Button variant="secondary" size="comfy" aria-haspopup="dialog" disabled={starter.isBusy} onClick={openPicker}>
            Start another
          </Button>
        </div>
      </>
    );
  } else {
    // Rest day or nothing planned: a compact card; the picker ends with "Empty workout".
    compact = true;
    body = (
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className={LABEL}>Workout</span>
          <h2 className="truncate text-base font-semibold text-ink">{isRestDay ? "Rest day" : "Nothing planned today"}</h2>
        </div>
        <Button
          variant="secondary"
          size="comfy"
          aria-haspopup="dialog"
          isLoading={starter.isNavigating && !isPickerOpen}
          disabled={starter.isBusy}
          onClick={openPicker}
        >
          Start a workout
        </Button>
      </div>
    );
  }

  return (
    <Surface
      as="section"
      aria-label="Today's workout"
      className={cn(compact && !showWeek && "py-3.5", !compact && !active && (Boolean(todayRoutine) || !done) && "pb-1.5")}
    >
      {showWeek && <WeekStrip week={week} />}
      {body}
      {!active && (
        <StartWorkoutSheet
          isOpen={isPickerOpen}
          onClose={() => setIsPickerOpen(false)}
          routines={routines}
          plannedRoutineIds={plannedRoutineIds}
          today={today}
          starter={starter}
        />
      )}
      {starter.dialog}
    </Surface>
  );
}

export default WorkoutHero;
