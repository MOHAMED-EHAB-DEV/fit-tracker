/**
 * Week hints: coaching conventions, not medical advice and not rules the app
 * enforces. They never block anything; each says "Usually better: …". Pure,
 * so the Train tab's week plan and the Coach's week (Phase 4) read the same
 * rules.
 *
 * The thresholds are conventions written here once:
 *  - hard cardio: a zone 4 or 5 target, or two hours and more of cardio in one
 *    session (the long ride);
 *  - heavy legs: six or more working sets for legs in one session;
 *  - a hard day: a day with hard cardio or heavy legs;
 *  - a load jump: a planned week above 1.3 x the last four weeks' average
 *    (the common "about 10-30 % more a week" progression advice). A planned
 *    routine counts what its own recent sessions loaded (lib/workouts/schedule.ts),
 *    so the plan and the weeks before are on one scale; a routine never done
 *    counts on the planning scale below, as does a finished session with no
 *    load stored, so a week without efforts is not read as no training.
 */
import { routineKind, type RoutineKind } from "@/lib/training/load";
import { EFFORT_FOR_ZONE, type Zone } from "@/lib/training/zones";
import { activityOf } from "@/lib/workouts/activities";
import type { WeekdayKey } from "@/lib/time";

export const HARD_CARDIO_MIN_ZONE = 4;
export const HARD_CARDIO_MIN_SECONDS = 2 * 60 * 60;
export const HEAVY_LEG_SETS = 6;
export const LOAD_JUMP_RATIO = 1.3;
/** A strength set with its rest, when nothing better is known (the figure `lib/workouts/calc.ts` uses). */
export const SECONDS_PER_SET = 150;
/** A cardio set with no time target: the routine editor's default set time. */
export const CARDIO_SET_DEFAULT_SECONDS = 10 * 60;
/** Effort assumed for a planned cardio set with no zone target (zone 2). */
export const DEFAULT_CARDIO_ZONE: Zone = 2;
/** Effort assumed for planned gym work (a moderate session). */
export const GYM_PLANNED_EFFORT = 6;

/** What the rules need to know about one planned session. */
export interface SessionFacts {
  name: string;
  kind: RoutineKind;
  /** About how long it takes, in whole minutes (5-minute steps, at least 5). */
  minutes: number;
  hardCardio: boolean;
  heavyLegs: boolean;
  /** Planned load: minutes x effort, from the cardio targets' zones and a moderate effort for gym work. */
  load: number;
  /** Cardio: the highest target zone (a set without one counts as zone 2); absent without cardio. */
  topZone?: Zone;
}

export interface RoutineForFacts {
  name: string;
  exercises: ReadonlyArray<{
    trackingType: string;
    muscleGroup: string;
    /** Cardio: the rest timer, which the live workout runs after every set but the last. */
    restSec?: number | null;
    /** Cardio: the activity, whose typical speed turns a distance-only target into time. */
    activity?: string | null;
    sets: ReadonlyArray<{
      type: string;
      targetDurationSec?: number | null;
      targetZone?: number | null;
      targetDistanceM?: number | null;
    }>;
  }>;
}

/** A planned cardio set's seconds: its time target, else its distance at the activity's typical speed, else the default. */
function plannedCardioSeconds(
  set: { targetDurationSec?: number | null; targetDistanceM?: number | null },
  activity: string | null | undefined
): number {
  if (set.targetDurationSec && set.targetDurationSec > 0) return set.targetDurationSec;
  if (set.targetDistanceM && set.targetDistanceM > 0) {
    const speedKmh = (activityOf(activity) ?? activityOf("other"))!.typicalSpeedKmh;
    return Math.round((set.targetDistanceM / 1000 / speedKmh) * 3600);
  }
  return CARDIO_SET_DEFAULT_SECONDS;
}

const isZone = (value: number | null | undefined): value is Zone =>
  value === 1 || value === 2 || value === 3 || value === 4 || value === 5;

/**
 * The facts of a routine (or a Coach block shaped like one). Minutes: a
 * strength set with its rest is 150 s; a cardio set is its time target (or its
 * distance at the activity's typical speed, or 10 minutes), plus the rests
 * between cardio sets.
 */
export function routineFacts(routine: RoutineForFacts): SessionFacts {
  let seconds = 0;
  let cardioSeconds = 0;
  let load = 0;
  let hardZone = false;
  let topZone: Zone | undefined;
  let legSets = 0;
  for (const exercise of routine.exercises) {
    const cardio = exercise.trackingType === "cardio";
    // The rests between cardio sets count as time (easy riding or a pause), not as load.
    if (cardio && exercise.sets.length > 1) seconds += Math.max(0, exercise.restSec ?? 0) * (exercise.sets.length - 1);
    for (const set of exercise.sets) {
      if (cardio) {
        const setSeconds = plannedCardioSeconds(set, exercise.activity);
        const zone = isZone(set.targetZone) ? set.targetZone : DEFAULT_CARDIO_ZONE;
        seconds += setSeconds;
        cardioSeconds += setSeconds;
        load += (setSeconds / 60) * EFFORT_FOR_ZONE[zone];
        if (zone >= HARD_CARDIO_MIN_ZONE) hardZone = true;
        if (topZone === undefined || zone > topZone) topZone = zone;
      } else {
        seconds += SECONDS_PER_SET;
        load += (SECONDS_PER_SET / 60) * GYM_PLANNED_EFFORT;
        if (exercise.muscleGroup === "legs" && set.type !== "warmup") legSets += 1;
      }
    }
  }
  return {
    name: routine.name,
    kind: routineKind(routine.exercises),
    minutes: Math.max(5, Math.round(seconds / 60 / 5) * 5),
    hardCardio: hardZone || cardioSeconds >= HARD_CARDIO_MIN_SECONDS,
    heavyLegs: legSets >= HEAVY_LEG_SETS,
    load: Math.round(load),
    ...(topZone !== undefined ? { topZone } : {}),
  };
}

/**
 * A finished session's load for the load rule: its stored load, else an
 * estimate on the planning scale (its cardio minutes at zone 2's effort, the
 * rest of its time at the planned gym effort).
 */
export function historySessionLoad(session: {
  load?: number | null;
  durationSec?: number | null;
  cardioSec?: number | null;
}): number {
  if (typeof session.load === "number" && session.load > 0) return session.load;
  const cardioSeconds = Math.max(0, session.cardioSec ?? 0);
  const otherSeconds = Math.max(0, (session.durationSec ?? 0) - cardioSeconds);
  return Math.round(
    (cardioSeconds / 60) * EFFORT_FOR_ZONE[DEFAULT_CARDIO_ZONE] + (otherSeconds / 60) * GYM_PLANNED_EFFORT
  );
}

export type WeekHintRule = "same-day" | "legs-before-hard" | "no-rest" | "hard-in-a-row" | "load-jump";

export interface WeekHint {
  rule: WeekHintRule;
  /** The days it is about, in week order (empty for the whole week). */
  days: WeekdayKey[];
  /** "Usually better: …" */
  message: string;
}

export interface WeekPlanDay {
  dayOfWeek: WeekdayKey;
  sessions: SessionFacts[];
}

const isHardDay = (day: WeekPlanDay) => day.sessions.some((session) => session.hardCardio || session.heavyLegs);
/** "monday" -> "Monday". */
const label = (day: WeekdayKey) => day.charAt(0).toUpperCase() + day.slice(1);

/**
 * The hints for a week, in the order of the rules. `days` is the week in
 * order (the plan repeats, so the last day is followed by the first).
 * `recentWeeklyLoads` is the load of each of the last four weeks (a week
 * with nothing in it as 0); empty, or with no load in it, the load rule says
 * nothing.
 */
export function weekHints(days: readonly WeekPlanDay[], recentWeeklyLoads: readonly number[] = []): WeekHint[] {
  const hints: WeekHint[] = [];
  const planned = days.filter((day) => day.sessions.length > 0);
  if (planned.length === 0) return hints;

  // 1. Hard cardio and heavy legs on the same day.
  const sameDay = days.filter(
    (day) => day.sessions.some((session) => session.hardCardio) && day.sessions.some((session) => session.heavyLegs)
  );
  if (sameDay.length > 0) {
    hints.push({
      rule: "same-day",
      days: sameDay.map((day) => day.dayOfWeek),
      message: `Usually better: hard cardio and heavy legs on different days (${sameDay.map((day) => label(day.dayOfWeek)).join(", ")}).`,
    });
  }

  // 2. Heavy legs the day before hard cardio (the week repeats: the last day comes before the first).
  const before: WeekdayKey[][] = [];
  if (days.length > 1) {
    days.forEach((day, index) => {
      const next = days[(index + 1) % days.length];
      if (day.sessions.some((session) => session.heavyLegs) && next.sessions.some((session) => session.hardCardio)) {
        before.push([day.dayOfWeek, next.dayOfWeek]);
      }
    });
  }
  if (before.length > 0) {
    hints.push({
      rule: "legs-before-hard",
      days: Array.from(new Set(before.flat())),
      message: `Usually better: not heavy legs the day before hard cardio (${before
        .map(([legs, hard]) => `${label(legs)}, then ${label(hard)}`)
        .join("; ")}).`,
    });
  }

  // 3. No rest day in the week.
  if (days.length === 7 && days.every((day) => day.sessions.length > 0)) {
    hints.push({ rule: "no-rest", days: [], message: "Usually better: at least one rest day a week." });
  }

  // 4. Three hard days in a row (around the end of the week too): read the week from its first easy day.
  const hard = days.map(isHardDay);
  if (hard.filter(Boolean).length >= 3) {
    const start = hard.indexOf(false);
    const order = start === -1 ? [...days] : [...days.slice(start), ...days.slice(0, start)];
    const inRuns: WeekdayKey[] = [];
    let run: WeekdayKey[] = [];
    for (const day of [...order, null]) {
      if (day && isHardDay(day)) {
        run.push(day.dayOfWeek);
      } else {
        if (run.length >= 3) inRuns.push(...run);
        run = [];
      }
    }
    if (inRuns.length > 0) {
      hints.push({
        rule: "hard-in-a-row",
        days: inRuns,
        message: `Usually better: an easier day after two hard ones (${inRuns.map(label).join(", ")}).`,
      });
    }
  }

  // 5. This week's planned load far above the last four weeks' average.
  const weeks = recentWeeklyLoads.slice(-4);
  const average = weeks.length > 0 ? weeks.reduce((sum, load) => sum + Math.max(0, load), 0) / 4 : 0;
  const plannedLoad = planned.reduce((sum, day) => sum + day.sessions.reduce((total, session) => total + session.load, 0), 0);
  if (average > 0 && plannedLoad > average * LOAD_JUMP_RATIO) {
    hints.push({
      rule: "load-jump",
      days: [],
      message: `Usually better: build up gradually; this week's plan is about ${(plannedLoad / average).toFixed(1)} × your last four weeks' load.`,
    });
  }

  return hints;
}
