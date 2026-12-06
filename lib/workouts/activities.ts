/**
 * The built-in cardio activities. Pure data, shared by the server and the
 * browser (no database or framework imports).
 *
 * Each activity is one global catalog entry with tracking type "cardio",
 * marked with a stable `activity` key (lib/workouts/cardio-catalog.ts makes
 * sure the entries exist). A custom cardio exercise has no key and is treated
 * as "other".
 *
 * Default METs are from the 2024 Adult Compendium of Physical Activities
 * (https://pacompendium.com, values copied 2026-12-05); `metCode` is the
 * Compendium code. They are used only when a catalog entry is created: an
 * existing entry that is adopted keeps its own MET.
 */

export const ACTIVITY_KEYS = ["ride_outdoor", "ride_indoor", "run", "walk", "row", "elliptical", "swim", "other"] as const;
export type ActivityKey = (typeof ACTIVITY_KEYS)[number];

/**
 * How a continuous set's energy is worked out when it has no power reading
 * (lib/workouts/energy.ts):
 *  - ride_speed: average speed (Compendium road-cycling rows), else effort, else the entry's MET;
 *  - ride_indoor: effort, else the Compendium's stationary-bike MET (distance on a trainer is not a real speed);
 *  - run_speed / walk_speed: average speed, interpolated between the Compendium's rows, else the entry's MET;
 *  - met: the entry's MET.
 */
export type EnergyModel = "ride_speed" | "ride_indoor" | "run_speed" | "walk_speed" | "met";

export interface ActivityDefinition {
  key: ActivityKey;
  /** What the app calls it ("Outdoor ride"). */
  label: string;
  energy: EnergyModel;
  /** MET for a catalog entry this module creates. */
  met: number;
  /** Compendium code of `met` ("app default" when the Compendium has no single row). */
  metCode: string;
  /** km/h. Turns a set that has a distance but no time into a time. */
  typicalSpeedKmh: number;
  /** Whether the log form asks for a distance. */
  hasDistance: boolean;
  /** Name, main muscle and equipment of a catalog entry this module creates. */
  catalogName: string;
  primaryMuscle: string;
  equipment: string;
  /**
   * Names of existing global catalog entries that are taken over for this
   * activity, in order of preference. Compared after normalizing (lower case,
   * no punctuation), so "Bicycling, Stationary" matches "bicycling stationary".
   * Treadmill entries are left alone: a run outside would show as "Treadmill
   * Running" (no one has cardio history to carry over yet).
   */
  adoptNames: readonly string[];
}

export const ACTIVITIES: readonly ActivityDefinition[] = [
  {
    key: "ride_outdoor",
    label: "Outdoor ride",
    energy: "ride_speed",
    met: 7.0,
    metCode: "01014",
    typicalSpeedKmh: 20,
    hasDistance: true,
    catalogName: "Outdoor Ride",
    primaryMuscle: "Quadriceps",
    equipment: "other",
    adoptNames: ["Bicycling", "Outdoor Ride", "Cycling", "Road Cycling", "Road Bike", "Bike Ride"],
  },
  {
    key: "ride_indoor",
    label: "Indoor ride",
    energy: "ride_indoor",
    met: 6.8,
    metCode: "01200",
    typicalSpeedKmh: 20,
    hasDistance: true,
    catalogName: "Indoor Ride",
    primaryMuscle: "Quadriceps",
    equipment: "machine",
    adoptNames: [
      "Bicycling, Stationary",
      "Stationary Bike",
      "Indoor Ride",
      "Indoor Cycling",
      "Exercise Bike",
      "Spin Bike",
      "Recumbent Bike",
    ],
  },
  {
    key: "run",
    label: "Run",
    energy: "run_speed",
    met: 8.0,
    metCode: "12150",
    typicalSpeedKmh: 10,
    hasDistance: true,
    catalogName: "Run",
    primaryMuscle: "Quadriceps",
    equipment: "other",
    adoptNames: ["Running", "Run", "Jogging"],
  },
  {
    key: "walk",
    label: "Walk",
    energy: "walk_speed",
    met: 3.8,
    metCode: "17190",
    typicalSpeedKmh: 5,
    hasDistance: true,
    catalogName: "Walk",
    primaryMuscle: "Quadriceps",
    equipment: "other",
    adoptNames: ["Walking", "Walk"],
  },
  {
    key: "row",
    label: "Rowing",
    energy: "met",
    met: 5.0,
    metCode: "02071",
    typicalSpeedKmh: 12,
    hasDistance: true,
    catalogName: "Rowing",
    primaryMuscle: "Middle Back",
    equipment: "machine",
    adoptNames: ["Rowing, Stationary", "Rowing Machine", "Rowing", "Indoor Rowing", "Rowing Ergometer"],
  },
  {
    key: "elliptical",
    label: "Elliptical",
    energy: "met",
    met: 5.0,
    metCode: "02048",
    typicalSpeedKmh: 8,
    hasDistance: false,
    catalogName: "Elliptical",
    primaryMuscle: "Quadriceps",
    equipment: "machine",
    adoptNames: ["Elliptical Trainer", "Elliptical", "Cross Trainer"],
  },
  {
    key: "swim",
    label: "Swim",
    energy: "met",
    met: 5.8,
    metCode: "18240",
    typicalSpeedKmh: 2.5,
    hasDistance: true,
    catalogName: "Swim",
    primaryMuscle: "Lats",
    equipment: "other",
    adoptNames: ["Swimming", "Swim", "Lap Swimming"],
  },
  {
    key: "other",
    label: "Other cardio",
    energy: "met",
    met: 5.0,
    metCode: "app default",
    typicalSpeedKmh: 8,
    hasDistance: true,
    catalogName: "Other Cardio",
    primaryMuscle: "Quadriceps",
    equipment: "other",
    adoptNames: ["Other Cardio"],
  },
];

const BY_KEY = new Map<string, ActivityDefinition>(ACTIVITIES.map((activity) => [activity.key, activity]));

export function isActivityKey(value: unknown): value is ActivityKey {
  return typeof value === "string" && BY_KEY.has(value);
}

/** The activity for a stored key, or null for a missing or unknown key. */
export function activityOf(key: string | null | undefined): ActivityDefinition | null {
  return key ? BY_KEY.get(key) ?? null : null;
}

/** The activity a cardio exercise counts as: its own key, else "other". */
export function activityForExercise(exercise: { activity?: string | null }): ActivityDefinition {
  return activityOf(exercise.activity) ?? (BY_KEY.get("other") as ActivityDefinition);
}

/** True for the two ride activities. */
export function isRide(key: string | null | undefined): boolean {
  return key === "ride_outdoor" || key === "ride_indoor";
}
