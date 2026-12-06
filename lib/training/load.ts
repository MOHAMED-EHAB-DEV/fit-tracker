/**
 * Training load and the kind of a routine. Pure, shared by the server and the browser.
 *
 * Load = minutes x effort (1-10): the session-RPE method (Foster et al.,
 * J Strength Cond Res 2001;15:109-115). Effort is what the user enters for
 * the session; when it is missing it comes from the cardio sets: the effort
 * they were rated, else their average heart rate, else their average power,
 * through the zone (lib/training/zones.ts); otherwise the session has no load.
 *
 * Minutes: the session's own effort covers the whole session (never shorter
 * than its cardio); an effort read from the cardio sets covers only the
 * cardio time, the part it describes.
 */
import { EFFORT_FOR_ZONE, zoneForHeartRate, zoneForPower } from "@/lib/training/zones";

export interface LoadInput {
  durationSec: number | null | undefined;
  /** Seconds of logged cardio sets. */
  cardioSec?: number | null;
  /** The user's effort for the session, 1 to 10. */
  effort?: number | null;
  /** The effort the cardio sets were rated (1 to 10, time-weighted). */
  cardioEffort?: number | null;
  avgHr?: number | null;
  avgPowerW?: number | null;
  /** Maximum heart rate (the user's own or the estimate). */
  maxHr?: number | null;
  ftpW?: number | null;
}

const isEffort = (value: number | null | undefined): value is number => value != null && value >= 1 && value <= 10;

/** The effort a load is computed with, and where it came from. */
export function loadEffort(
  input: Omit<LoadInput, "durationSec" | "cardioSec">
): { effort: number; from: "effort" | "set_effort" | "heart_rate" | "power" } | null {
  if (isEffort(input.effort)) return { effort: input.effort, from: "effort" };
  if (isEffort(input.cardioEffort)) return { effort: input.cardioEffort, from: "set_effort" };
  const hrZone = zoneForHeartRate(input.avgHr, input.maxHr);
  if (hrZone) return { effort: EFFORT_FOR_ZONE[hrZone], from: "heart_rate" };
  const powerZone = zoneForPower(input.avgPowerW, input.ftpW);
  if (powerZone) return { effort: EFFORT_FOR_ZONE[powerZone], from: "power" };
  return null;
}

/** Whole-number load of a session, or null when no effort can be worked out. */
export function sessionLoad(input: LoadInput): number | null {
  const effort = loadEffort(input);
  if (!effort) return null;
  const session = input.durationSec && input.durationSec > 0 ? input.durationSec : 0;
  const cardio = input.cardioSec && input.cardioSec > 0 ? input.cardioSec : 0;
  const seconds = effort.from === "effort" ? Math.max(session, cardio) : cardio > 0 ? cardio : session;
  if (seconds <= 0) return null;
  return Math.round((seconds / 60) * effort.effort);
}

export type RoutineKind = "gym" | "cardio" | "mixed";

/** "cardio" when every exercise is cardio, "mixed" when some are, else "gym" (an empty routine is gym). */
export function routineKind(exercises: ReadonlyArray<{ trackingType: string }>): RoutineKind {
  if (exercises.length === 0) return "gym";
  const cardio = exercises.filter((exercise) => exercise.trackingType === "cardio").length;
  if (cardio === 0) return "gym";
  return cardio === exercises.length ? "cardio" : "mixed";
}
