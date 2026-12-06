/**
 * Energy cost of continuous work (rides, runs, walks, holds). Pure, shared by
 * the server and the browser.
 *
 * Source of every MET below: the 2024 Adult Compendium of Physical
 * Activities, https://pacompendium.com/bicycling/ , /running/ and /walking/
 * (values copied 2026-12-05). The Compendium's code is next to each value.
 * These are the standard published estimates for an average adult, not a
 * measurement of the user.
 */
import { activityOf } from "@/lib/workouts/activities";

const KMH_PER_MPH = 1.609344;

/** Road cycling by average speed (codes 01010-01060). Bands, not interpolated: the Compendium lists ranges. */
export const RIDE_SPEED_BANDS: ReadonlyArray<{ fromKmh: number; met: number; code: string }> = [
  { fromKmh: 0, met: 4.0, code: "01010" }, // below 10 mph (16 km/h)
  { fromKmh: 16, met: 6.8, code: "01020" }, // 10-11.9 mph
  { fromKmh: 19.3, met: 8.0, code: "01030" }, // 12-13.9 mph
  { fromKmh: 22.5, met: 10.0, code: "01040" }, // 14-15.9 mph
  { fromKmh: 25.7, met: 12.0, code: "01050" }, // 16-19 mph (the plan extends it to 32.1 km/h)
  { fromKmh: 32.2, met: 16.8, code: "01060" }, // above 20 mph
];

/** Cycling at a self-chosen pace, by effort (codes 01015, 01016, 01017). */
export const RIDE_EFFORT_MET = { easy: 4.3, moderate: 7.0, vigorous: 9.0 } as const;

/** Stationary bike, general (code 01200): an indoor ride with no effort given. */
export const INDOOR_RIDE_MET = 6.8;

/**
 * Running by speed (codes 12028-12135). A row given as a range ("4 to 4.2 mph")
 * is placed at its middle; speeds between rows are interpolated, speeds
 * outside the table take the nearest end.
 */
export const RUN_SPEED_POINTS: ReadonlyArray<{ kmh: number; met: number; code: string }> = [
  { kmh: 4.1 * KMH_PER_MPH, met: 6.5, code: "12028" }, // 4 to 4.2 mph
  { kmh: 4.55 * KMH_PER_MPH, met: 7.8, code: "12029" }, // 4.3 to 4.8 mph
  { kmh: 5.1 * KMH_PER_MPH, met: 8.5, code: "12030" }, // 5.0 to 5.2 mph
  { kmh: 5.65 * KMH_PER_MPH, met: 9.0, code: "12045" }, // 5.5 to 5.8 mph
  { kmh: 6.15 * KMH_PER_MPH, met: 9.3, code: "12050" }, // 6 to 6.3 mph
  { kmh: 6.7 * KMH_PER_MPH, met: 10.5, code: "12060" },
  { kmh: 7 * KMH_PER_MPH, met: 11.0, code: "12070" },
  { kmh: 7.5 * KMH_PER_MPH, met: 11.8, code: "12080" },
  { kmh: 8 * KMH_PER_MPH, met: 12.0, code: "12090" },
  { kmh: 8.6 * KMH_PER_MPH, met: 12.5, code: "12100" },
  { kmh: 9 * KMH_PER_MPH, met: 13.0, code: "12110" },
  { kmh: 9.45 * KMH_PER_MPH, met: 14.8, code: "12115" }, // 9.3 to 9.6 mph
  { kmh: 10 * KMH_PER_MPH, met: 14.8, code: "12120" },
  { kmh: 11 * KMH_PER_MPH, met: 16.8, code: "12130" },
  { kmh: 12 * KMH_PER_MPH, met: 18.5, code: "12132" },
  { kmh: 13 * KMH_PER_MPH, met: 19.8, code: "12134" },
  { kmh: 14 * KMH_PER_MPH, met: 23.0, code: "12135" },
];

/** Walking on level, firm ground by speed (codes 17152-17231), placed and interpolated like running. */
export const WALK_SPEED_POINTS: ReadonlyArray<{ kmh: number; met: number; code: string }> = [
  { kmh: 2.2 * KMH_PER_MPH, met: 2.8, code: "17152" }, // 2.0 to 2.4 mph
  { kmh: 2.5 * KMH_PER_MPH, met: 3.0, code: "17170" },
  { kmh: 3.1 * KMH_PER_MPH, met: 3.8, code: "17190" }, // 2.8 to 3.4 mph
  { kmh: 3.7 * KMH_PER_MPH, met: 4.8, code: "17200" }, // 3.5 to 3.9 mph
  { kmh: 4.2 * KMH_PER_MPH, met: 5.5, code: "17220" }, // 4.0 to 4.4 mph
  { kmh: 4.7 * KMH_PER_MPH, met: 7.0, code: "17230" }, // 4.5 to 4.9 mph
  { kmh: 5.25 * KMH_PER_MPH, met: 8.5, code: "17231" }, // 5.0 to 5.5 mph
];

export function rideMetForSpeed(kmh: number): number {
  let met = RIDE_SPEED_BANDS[0].met;
  for (const band of RIDE_SPEED_BANDS) if (kmh >= band.fromKmh) met = band.met;
  return met;
}

/** Linear interpolation over a speed table, clamped to its ends. */
export function interpolateMet(points: ReadonlyArray<{ kmh: number; met: number }>, kmh: number): number {
  if (kmh <= points[0].kmh) return points[0].met;
  const last = points[points.length - 1];
  if (kmh >= last.kmh) return last.met;
  for (let index = 1; index < points.length; index += 1) {
    const upper = points[index];
    if (kmh <= upper.kmh) {
      const lower = points[index - 1];
      const share = (kmh - lower.kmh) / (upper.kmh - lower.kmh);
      return Math.round((lower.met + share * (upper.met - lower.met)) * 100) / 100;
    }
  }
  return last.met;
}

/** Effort 1-10 as the Compendium's three self-chosen paces: zones 1-2 easy, 3 moderate, 4-5 vigorous. */
export function effortPace(effort: number): keyof typeof RIDE_EFFORT_MET {
  const zone = Math.min(5, Math.max(1, Math.ceil(effort / 2)));
  if (zone <= 2) return "easy";
  if (zone === 3) return "moderate";
  return "vigorous";
}

export const DEFAULT_MET = 5;
/** The highest MET taken as plausible (catalog values above it fall back to the default; power is capped at it). */
export const MAX_MET = 20;

/** The catalog entry's MET, or the app default when it is missing or implausible. */
export function catalogMet(metValue: number | null | undefined): number {
  const raw = Number(metValue);
  return Number.isFinite(raw) && raw >= 1 && raw <= MAX_MET ? raw : DEFAULT_MET;
}

export interface ContinuousSetInput {
  durationSec: number | null;
  distanceM: number | null;
  /** The set's own effort (1-10). */
  rpe?: number | null;
}

/**
 * The MET of one continuous set without a power reading, by the plan's order:
 * average speed (outdoor ride, run, walk), then effort (rides), then the
 * catalog entry's MET. `seconds` is the set's own time (or its distance at the
 * activity's typical speed); `sessionEffort` stands in when the set has none.
 */
export function continuousSetMet(
  set: ContinuousSetInput,
  exercise: { activity?: string | null; metValue?: number | null },
  seconds: number,
  sessionEffort?: number | null
): number {
  const activity = activityOf(exercise.activity);
  const distanceKm = (set.distanceM ?? 0) / 1000;
  const speedKmh = distanceKm > 0 && seconds > 0 ? distanceKm / (seconds / 3600) : 0;
  const effort = set.rpe ?? sessionEffort ?? null;

  switch (activity?.energy) {
    case "ride_speed":
      if (speedKmh > 0) return rideMetForSpeed(speedKmh);
      if (effort != null) return RIDE_EFFORT_MET[effortPace(effort)];
      break;
    case "ride_indoor":
      return effort != null ? RIDE_EFFORT_MET[effortPace(effort)] : INDOOR_RIDE_MET;
    case "run_speed":
      if (speedKmh > 0) return interpolateMet(RUN_SPEED_POINTS, speedKmh);
      break;
    case "walk_speed":
      if (speedKmh > 0) return interpolateMet(WALK_SPEED_POINTS, speedKmh);
      break;
    default:
      break;
  }
  return catalogMet(exercise.metValue);
}

/** Seconds a continuous set stands for: its own time, else its distance at the activity's typical speed. */
export function continuousSetSeconds(set: ContinuousSetInput, exercise: { activity?: string | null }): number {
  if ((set.durationSec ?? 0) >= 1) return set.durationSec as number;
  const distanceKm = (set.distanceM ?? 0) / 1000;
  if (distanceKm <= 0) return 0;
  const speed = (activityOf(exercise.activity) ?? activityOf("other"))!.typicalSpeedKmh;
  return Math.round((distanceKm / speed) * 3600);
}
