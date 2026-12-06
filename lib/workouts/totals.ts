/**
 * Every total of a session in one place: the set counts and volume, calories,
 * cardio distance and time, and load. Pure, so the server (finish, edit, the
 * cardio log) and tests compute them the same way from stored session data.
 */
import { computeTotals, estimateSessionCalories, isSetLogged, type CalcExercise, type CalcSet } from "@/lib/workouts/calc";
import { sessionLoad } from "@/lib/training/load";

export interface TrainingProfile {
  bodyWeightKg: number | null;
  /** Maximum heart rate: the user's own, else the estimate from their age. */
  maxHr: number | null;
  ftpW: number | null;
}

export interface TotalsSet extends CalcSet {
  avgHr?: number | null;
  maxHr?: number | null;
  elevationGainM?: number | null;
}

export interface TotalsExercise extends CalcExercise {
  sets: TotalsSet[];
}

export interface SessionTotalsResult {
  volumeKg: number;
  completedSets: number;
  totalSets: number;
  reps: number;
  calories: number;
  /** Metres of logged cardio sets. */
  distanceM: number;
  /** Seconds of logged cardio sets (their own times). */
  cardioSec: number;
  /** Minutes x effort, or null when no effort can be worked out. */
  load: number | null;
}

/** Time-weighted average of a per-set reading over the logged cardio sets that have it. */
function weightedAverage(exercises: TotalsExercise[], read: (set: TotalsSet) => number | null | undefined): number | null {
  let weighted = 0;
  let seconds = 0;
  for (const exercise of exercises) {
    if (exercise.trackingType !== "cardio") continue;
    for (const set of exercise.sets) {
      const value = read(set);
      const duration = set.durationSec ?? 0;
      if (!value || value <= 0 || duration <= 0 || !isSetLogged(set, exercise.trackingType)) continue;
      weighted += value * duration;
      seconds += duration;
    }
  }
  return seconds > 0 ? Math.round(weighted / seconds) : null;
}

/**
 * What a session's cardio sets measured, for display: time-weighted average
 * heart rate and power, the highest maximum heart rate, the summed climb.
 */
export function cardioReadings(exercises: TotalsExercise[]): {
  avgHr: number | null;
  maxHr: number | null;
  avgPowerW: number | null;
  elevationGainM: number | null;
} {
  let maxHr: number | null = null;
  let climb: number | null = null;
  for (const exercise of exercises) {
    if (exercise.trackingType !== "cardio") continue;
    for (const set of exercise.sets) {
      if (!isSetLogged(set, exercise.trackingType)) continue;
      if (set.maxHr != null && set.maxHr > 0) maxHr = Math.max(maxHr ?? 0, set.maxHr);
      if (set.elevationGainM != null && set.elevationGainM > 0) climb = (climb ?? 0) + set.elevationGainM;
    }
  }
  return { ...sessionAverages(exercises), maxHr, elevationGainM: climb == null ? null : Math.round(climb) };
}

/**
 * The effort the cardio sets carry (the live workout's 1-10 picker),
 * time-weighted and rounded to a half, or null when none has one.
 */
export function cardioSetEffort(exercises: TotalsExercise[]): number | null {
  let weighted = 0;
  let seconds = 0;
  for (const exercise of exercises) {
    if (exercise.trackingType !== "cardio") continue;
    for (const set of exercise.sets) {
      const effort = set.rpe;
      const duration = set.durationSec ?? 0;
      if (effort == null || effort < 1 || effort > 10 || duration <= 0 || !isSetLogged(set, exercise.trackingType)) continue;
      weighted += effort * duration;
      seconds += duration;
    }
  }
  return seconds > 0 ? Math.round((weighted / seconds) * 2) / 2 : null;
}

/** Metres and seconds of the logged cardio sets (unrounded). */
export function cardioSums(exercises: TotalsExercise[]): { distanceM: number; cardioSec: number } {
  let distanceM = 0;
  let cardioSec = 0;
  for (const exercise of exercises) {
    if (exercise.trackingType !== "cardio") continue;
    for (const set of exercise.sets) {
      if (!isSetLogged(set, exercise.trackingType)) continue;
      distanceM += set.distanceM ?? 0;
      cardioSec += set.durationSec ?? 0;
    }
  }
  return { distanceM, cardioSec };
}

/**
 * Metres and seconds of the logged cardio sets that have both, for an average
 * speed: a set with only a time (an elliptical) or only a distance would skew it.
 */
export function cardioSpeedSums(exercises: TotalsExercise[]): { distanceM: number; cardioSec: number } {
  let distanceM = 0;
  let cardioSec = 0;
  for (const exercise of exercises) {
    if (exercise.trackingType !== "cardio") continue;
    for (const set of exercise.sets) {
      const distance = set.distanceM ?? 0;
      const duration = set.durationSec ?? 0;
      if (distance <= 0 || duration <= 0 || !isSetLogged(set, exercise.trackingType)) continue;
      distanceM += distance;
      cardioSec += duration;
    }
  }
  return { distanceM, cardioSec };
}

/** The session's average heart rate and power across its cardio sets (time-weighted). */
export function sessionAverages(exercises: TotalsExercise[]): { avgHr: number | null; avgPowerW: number | null } {
  return {
    avgHr: weightedAverage(exercises, (set) => set.avgHr),
    avgPowerW: weightedAverage(exercises, (set) => set.avgPowerW),
  };
}

export function computeSessionTotals(
  exercises: TotalsExercise[],
  options: { durationSec: number | null; effort?: number | null; profile: TrainingProfile }
): SessionTotalsResult {
  const base = computeTotals(exercises);
  const { distanceM, cardioSec } = cardioSums(exercises);
  const averages = sessionAverages(exercises);
  return {
    ...base,
    calories: estimateSessionCalories({
      exercises,
      durationSec: options.durationSec,
      bodyWeightKg: options.profile.bodyWeightKg,
      effort: options.effort ?? null,
    }),
    distanceM: Math.round(distanceM),
    cardioSec: Math.round(cardioSec),
    load: sessionLoad({
      durationSec: options.durationSec,
      cardioSec,
      effort: options.effort ?? null,
      cardioEffort: cardioSetEffort(exercises),
      avgHr: averages.avgHr,
      avgPowerW: averages.avgPowerW,
      maxHr: options.profile.maxHr,
      ftpW: options.profile.ftpW,
    }),
  };
}
