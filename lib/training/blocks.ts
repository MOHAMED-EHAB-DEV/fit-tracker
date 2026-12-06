/**
 * Blocks: ready sessions the Coach places in a week. A block becomes an
 * ordinary routine only when the user applies the week (lib/training/week-apply.ts);
 * until then it is plain data, read by the rules like a routine. Pure, so the
 * Train tab can recompute a proposal's hints after a swap.
 *
 * Cardio blocks are one exercise: a warm-up set, the work sets and a cool-down
 * set, with the recovery between work sets as the exercise's rest timer (the
 * live workout also starts it after the warm-up). Which exercise depends on the
 * bike the user has: an outdoor ride, a stationary bike, or a run when there is
 * no bike (then no steady run longer than an hour is offered).
 *
 * Gym blocks are the six built-in templates plus two "strength for riders"
 * sessions, resolved against the catalog by name like the templates.
 */
import { routineFacts, type RoutineForFacts, type SessionFacts } from "@/lib/training/rules";
import type { Zone } from "@/lib/training/zones";
import type { ActivityKey } from "@/lib/workouts/activities";
import { WORKOUT_TEMPLATES, type TemplateExercise } from "@/lib/workouts/templates";

export const BIKE_ACCESS = ["outdoor", "indoor", "both", "none"] as const;
export type BikeAccess = (typeof BIKE_ACCESS)[number];

/** Minutes of easy riding before and after the work sets of an interval block. */
export const WARM_UP_MINUTES = 10;
export const COOL_DOWN_MINUTES = 10;
/** Without a bike the cardio blocks are runs, and no steady run longer than this is offered. */
export const LONGEST_RUN_MINUTES = 60;

export const CARDIO_BLOCK_KEYS = [
  "recovery-30",
  "endurance-60",
  "endurance-90",
  "endurance-120",
  "tempo-3x10",
  "threshold-4x8",
  "hard-5x3",
  "long-ride",
] as const;
export type CardioBlockKey = (typeof CARDIO_BLOCK_KEYS)[number];

export const RIDER_BLOCK_KEYS = ["riders-legs", "riders-back-core"] as const;
export type GymBlockKey = (typeof WORKOUT_TEMPLATES)[number]["id"] | (typeof RIDER_BLOCK_KEYS)[number];

interface CardioBlockDefinition {
  key: CardioBlockKey;
  /** "Tempo", "Endurance" ... */
  label: string;
  /** Steady blocks: one set of this many minutes. */
  steadyMinutes?: number;
  /** Interval blocks: work sets, each this long, with this recovery between them. */
  intervals?: { sets: number; minutes: number; recoveryMinutes: number };
  zone: Zone;
  /** One line for the Coach's list and the proposal. */
  summary: string;
}

const CARDIO_BLOCKS: readonly CardioBlockDefinition[] = [
  { key: "recovery-30", label: "Recovery", steadyMinutes: 30, zone: 1, summary: "30 min very easy (zone 1)" },
  { key: "endurance-60", label: "Endurance", steadyMinutes: 60, zone: 2, summary: "60 min steady (zone 2)" },
  { key: "endurance-90", label: "Endurance", steadyMinutes: 90, zone: 2, summary: "90 min steady (zone 2)" },
  { key: "endurance-120", label: "Endurance", steadyMinutes: 120, zone: 2, summary: "2 h steady (zone 2)" },
  {
    key: "tempo-3x10",
    label: "Tempo",
    intervals: { sets: 3, minutes: 10, recoveryMinutes: 5 },
    zone: 3,
    summary: "3 × 10 min at tempo (zone 3), 5 min easy between",
  },
  {
    key: "threshold-4x8",
    label: "Threshold",
    intervals: { sets: 4, minutes: 8, recoveryMinutes: 4 },
    zone: 4,
    summary: "4 × 8 min at threshold (zone 4), 4 min easy between",
  },
  {
    key: "hard-5x3",
    label: "Hard",
    intervals: { sets: 5, minutes: 3, recoveryMinutes: 3 },
    zone: 5,
    summary: "5 × 3 min hard (zone 5), 3 min easy between",
  },
  { key: "long-ride", label: "Long", steadyMinutes: 180, zone: 2, summary: "3 h steady (zone 2)" },
];

const ex = (names: string[], sets: number, repMin: number, repMax: number, restSec: number): TemplateExercise => ({
  names,
  sets,
  repMin,
  repMax,
  restSec,
});

/** The two gym sessions written for riders, in the templates' shape (catalog names with alternatives). */
const RIDER_TEMPLATES: ReadonlyArray<{ id: (typeof RIDER_BLOCK_KEYS)[number]; name: string; summary: string; exercises: TemplateExercise[] }> = [
  {
    id: "riders-legs",
    name: "Strength for riders: legs",
    summary: "Squat, Romanian deadlift, lunges, calves, plank",
    exercises: [
      ex(["Barbell Back Squat", "Barbell Squat", "Leg Press"], 3, 6, 8, 150),
      ex(["Romanian Deadlift"], 3, 8, 10, 120),
      ex(["Dumbbell Lunges", "Barbell Lunge"], 3, 8, 10, 90),
      ex(["Standing Calf Raise", "Seated Calf Raise"], 3, 12, 15, 60),
      { names: ["Plank"], sets: 3, repMin: null, repMax: null, durationSec: 45, restSec: 45 },
    ],
  },
  {
    id: "riders-back-core",
    name: "Strength for riders: back and core",
    summary: "Deadlift, rows, pulldown, face pull, core",
    exercises: [
      ex(["Barbell Deadlift"], 3, 5, 5, 180),
      ex(["Bent Over Barbell Row", "Bent Over Two-Dumbbell Row"], 3, 8, 10, 120),
      ex(["Lat Pulldown", "Wide-Grip Lat Pulldown", "Pull-Up", "Pullups"], 3, 10, 12, 90),
      ex(["Face Pull"], 3, 12, 15, 60),
      ex(["Hanging Leg Raise"], 3, 10, 12, 60),
      ex(["Ab Roller", "Cable Crunch"], 3, 10, 12, 60),
    ],
  },
];

/**
 * Leg exercises of the gym blocks, by their first catalog name: the rules need
 * a muscle group before the catalog is read. After "Apply week" the routine's
 * own catalog groups are used.
 */
const LEG_EXERCISES = new Set(
  [
    "Barbell Back Squat",
    "Barbell Squat",
    "Romanian Deadlift",
    "Leg Press",
    "Seated Leg Curl",
    "Standing Calf Raise",
    "Dumbbell Lunges",
  ].map((name) => name.toLowerCase())
);

export type BlockKind = "cardio" | "gym";

/** A block as the Coach, the proposal and "Apply week" see it. */
export interface BlockInfo {
  /** "tempo-3x10:ride_indoor" for cardio, the template key for gym: what a created routine stores. */
  id: string;
  key: CardioBlockKey | GymBlockKey;
  kind: BlockKind;
  name: string;
  summary: string;
  /** Cardio blocks: the activity of their one exercise. */
  activity: ActivityKey | null;
  facts: SessionFacts;
}

/** The cardio activity a block is done on, for the bike the user has. */
export function blockActivity(key: CardioBlockKey, bike: BikeAccess): ActivityKey {
  if (bike === "none") return "run";
  if (bike === "indoor") return "ride_indoor";
  if (bike === "outdoor") return "ride_outdoor";
  // Both: structured work indoors, steady riding outdoors.
  const definition = CARDIO_BLOCKS.find((block) => block.key === key);
  return definition?.intervals ? "ride_indoor" : "ride_outdoor";
}

function cardioName(definition: CardioBlockDefinition, activity: ActivityKey): string {
  const length = definition.intervals
    ? `${definition.intervals.sets} × ${definition.intervals.minutes} min`
    : definition.steadyMinutes! % 60 === 0 && definition.steadyMinutes! >= 120
      ? `${definition.steadyMinutes! / 60} h`
      : `${definition.steadyMinutes} min`;
  if (activity === "run") return `${definition.label} run ${length}`;
  if (activity === "ride_indoor") return `Indoor ${definition.label.toLowerCase()} ride ${length}`;
  return `${definition.label} ride ${length}`;
}

/** The sets of a cardio block's one exercise, in the routine editor's shape. */
export function cardioBlockSets(key: CardioBlockKey): {
  restSec: number | null;
  sets: Array<{ type: "warmup" | "working"; targetDurationSec: number; targetZone: Zone }>;
} {
  const definition = CARDIO_BLOCKS.find((block) => block.key === key);
  if (!definition) throw new Error(`Unknown cardio block "${key}"`);
  if (definition.intervals) {
    const { sets, minutes, recoveryMinutes } = definition.intervals;
    return {
      restSec: recoveryMinutes * 60,
      sets: [
        { type: "warmup", targetDurationSec: WARM_UP_MINUTES * 60, targetZone: 2 },
        ...Array.from({ length: sets }, () => ({ type: "working" as const, targetDurationSec: minutes * 60, targetZone: definition.zone })),
        // The cool-down is easy riding, kept as a working set at zone 1 (there is no cool-down set type).
        { type: "working", targetDurationSec: COOL_DOWN_MINUTES * 60, targetZone: 1 },
      ],
    };
  }
  return {
    restSec: null,
    sets: [{ type: "working", targetDurationSec: definition.steadyMinutes! * 60, targetZone: definition.zone }],
  };
}

function cardioFactsShape(name: string, key: CardioBlockKey, activity: ActivityKey): RoutineForFacts {
  const { restSec, sets } = cardioBlockSets(key);
  return { name, exercises: [{ trackingType: "cardio", muscleGroup: "cardio", restSec, activity, sets }] };
}

/** The template exercises of a gym block. */
export function gymBlockTemplate(key: string): { name: string; summary: string; exercises: TemplateExercise[] } | null {
  const template = WORKOUT_TEMPLATES.find((item) => item.id === key);
  if (template) return { name: template.name, summary: template.description, exercises: template.exercises };
  const rider = RIDER_TEMPLATES.find((item) => item.id === key);
  return rider ? { name: rider.name, summary: rider.summary, exercises: rider.exercises } : null;
}

function gymFactsShape(name: string, exercises: readonly TemplateExercise[]): RoutineForFacts {
  return {
    name,
    exercises: exercises.map((exercise) => ({
      trackingType: exercise.durationSec ? "duration" : "weight_reps",
      muscleGroup: LEG_EXERCISES.has(exercise.names[0].toLowerCase()) ? "legs" : "other",
      sets: Array.from({ length: exercise.sets }, () => ({ type: exercise.setType ?? "working" })),
    })),
  };
}

/** Every block a week can use, for the bike the user has. */
export function availableBlocks(bike: BikeAccess): BlockInfo[] {
  const cardio = CARDIO_BLOCKS.flatMap((definition): BlockInfo[] => {
    const activity = blockActivity(definition.key, bike);
    const name = cardioName(definition, activity);
    if (activity === "run" && (definition.steadyMinutes ?? 0) > LONGEST_RUN_MINUTES) return [];
    const facts = routineFacts(cardioFactsShape(name, definition.key, activity));
    return [{ id: `${definition.key}:${activity}`, key: definition.key, kind: "cardio", name, summary: definition.summary, activity, facts }];
  });
  const gym = [...WORKOUT_TEMPLATES.map((template) => template.id), ...RIDER_BLOCK_KEYS].map((key): BlockInfo => {
    const template = gymBlockTemplate(key)!;
    return {
      id: key,
      key,
      kind: "gym",
      name: template.name,
      summary: template.summary,
      activity: null,
      facts: routineFacts(gymFactsShape(template.name, template.exercises)),
    };
  });
  return [...cardio, ...gym];
}

/**
 * Reads a block id ("tempo-3x10:ride_indoor", "riders-legs") back into a block,
 * or null when it is not one: an unknown key, or a cardio key with an activity
 * no bike setting gives it.
 */
export function blockById(id: string): BlockInfo | null {
  const [key, activity] = id.split(":");
  if (activity === undefined) {
    if (!gymBlockTemplate(key)) return null;
    return availableBlocks("none").find((block) => block.id === key) ?? null;
  }
  const bike: BikeAccess | null =
    activity === "run" ? "none" : activity === "ride_indoor" ? "indoor" : activity === "ride_outdoor" ? "outdoor" : null;
  if (!bike) return null;
  return availableBlocks(bike).find((block) => block.id === id) ?? null;
}
