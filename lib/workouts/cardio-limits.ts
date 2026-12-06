/**
 * Limits for the cardio values of a workout, shared by the database models,
 * the request schemas (lib/validation/workouts.ts) and the forms, so a value
 * a form accepts is never refused by the server. Pure: no imports.
 */
export const CARDIO_LIMITS = {
  heartRate: { min: 30, max: 240 },
  powerW: { min: 0, max: 2500 },
  elevationGainM: { min: 0, max: 20_000 },
  zone: { min: 1, max: 5 },
  /** Session effort, 1 to 10 in halves. */
  effort: { min: 1, max: 10 },
  distanceM: { min: 0, max: 1_000_000 },
  /** One cardio set (a whole ride) may last up to a day; calories credit at most 12 hours a session. */
  durationSec: { min: 0, max: 86_400 },
} as const;

/** Where a session came from. A session without one was tracked live (or is older than the field). */
export const SESSION_SOURCES = ["live", "form", "gps", "file", "coach"] as const;
export type SessionSource = (typeof SESSION_SOURCES)[number];

/** True for 1, 1.5, 2 ... 10. */
export function isEffortValue(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= CARDIO_LIMITS.effort.min &&
    value <= CARDIO_LIMITS.effort.max &&
    Number.isInteger(value * 2)
  );
}
