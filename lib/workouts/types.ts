import type { MuscleGroup, SetType, TrackingType } from "@/lib/workouts/taxonomy";
import type { WeightUnit } from "@/lib/fitness/units";
import type { ActivityKey } from "@/lib/workouts/activities";
import type { SessionSource } from "@/lib/workouts/cardio-limits";
import type { RoutineKind } from "@/lib/training/load";

/**
 * Plain (JSON-safe) shapes shared by the API and the browser.
 * All weights are kilograms; `unit` is only how the user likes to see them.
 */

export interface RoutineSetDTO {
  type: SetType;
  repMin: number | null;
  repMax: number | null;
  targetWeightKg: number | null;
  targetDurationSec: number | null;
  targetRpe: number | null;
  /** Cardio targets: zone 1-5 and metres (absent on gym sets). */
  targetZone?: number | null;
  targetDistanceM?: number | null;
}

export interface RoutineExerciseDTO {
  id: string;
  exerciseId: string;
  name: string;
  primaryMuscle: string;
  muscleGroup: MuscleGroup;
  trackingType: TrackingType;
  unit: WeightUnit;
  restSec: number | null;
  notes: string;
  supersetGroup: number | null;
  /** The built-in cardio activity (absent for other exercises). */
  activity?: ActivityKey | null;
  sets: RoutineSetDTO[];
}

export interface RoutineDTO {
  id: string;
  name: string;
  notes: string;
  exercises: RoutineExerciseDTO[];
  lastPerformedAt: string | null;
  timesPerformed: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineSummaryDTO {
  id: string;
  name: string;
  exerciseCount: number;
  setCount: number;
  muscleGroups: MuscleGroup[];
  exerciseNames: string[];
  lastPerformedAt: string | null;
  timesPerformed: number;
  updatedAt: string;
}

export type PrKind = "e1rm" | "weight" | "reps" | "volume" | "duration" | "distance";

export interface SessionSetDTO {
  id: string;
  type: SetType;
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rpe: number | null;
  done: boolean;
  doneAt: string | null;
  /** Targets copied from the routine when the session started. */
  targetRepMin: number | null;
  targetRepMax: number | null;
  targetWeightKg: number | null;
  targetDurationSec: number | null;
  prKinds: PrKind[];
  /** Cardio readings and targets (absent on gym sets). */
  avgHr?: number | null;
  maxHr?: number | null;
  avgPowerW?: number | null;
  elevationGainM?: number | null;
  targetZone?: number | null;
  targetDistanceM?: number | null;
}

export interface SessionExerciseDTO {
  id: string;
  exerciseId: string;
  name: string;
  primaryMuscle: string;
  muscleGroup: MuscleGroup;
  trackingType: TrackingType;
  unit: WeightUnit;
  restSec: number | null;
  notes: string;
  supersetGroup: number | null;
  /** The built-in cardio activity (absent for other exercises). */
  activity?: ActivityKey | null;
  sets: SessionSetDTO[];
}

export interface SessionTotalsDTO {
  volumeKg: number;
  completedSets: number;
  totalSets: number;
  reps: number;
  calories: number;
  prCount: number;
  /** Metres and seconds of cardio (0 for a gym workout). */
  distanceM?: number;
  cardioSec?: number;
  /** Minutes x effort; null when the session has no effort, heart rate or power to work it out. */
  load?: number | null;
}

export interface SessionDTO {
  id: string;
  routineId: string | null;
  name: string;
  notes: string;
  status: "in_progress" | "completed";
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  localDate: string;
  exercises: SessionExerciseDTO[];
  totals: SessionTotalsDTO;
  version: number;
  /** True when the workout is being typed in afterwards instead of tracked live. */
  isPastLog: boolean;
  /** The user's effort for the whole session (1-10), when given. */
  effort?: number | null;
  /** How it was recorded; null when nothing was stored (a live workout, a past log, an older session). */
  source?: SessionSource | null;
  /** The stored route and series of a recorded or imported ride. */
  trackId?: string | null;
}

export interface SessionSummaryDTO {
  id: string;
  routineId: string | null;
  name: string;
  status: "in_progress" | "completed";
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
  localDate: string;
  exerciseCount: number;
  exerciseNames: string[];
  muscleGroups: MuscleGroup[];
  totals: SessionTotalsDTO;
  isPastLog: boolean;
  /** Built-in cardio activities in the session, in order (empty for a gym workout). */
  activities?: ActivityKey[];
  effort?: number | null;
  source?: SessionSource | null;
}

/** What the user did for an exercise the last time they performed it. */
export interface PreviousPerformanceDTO {
  exerciseId: string;
  sessionId: string;
  performedAt: string;
  sets: Array<{
    type: SetType;
    weightKg: number | null;
    reps: number | null;
    durationSec: number | null;
    distanceM: number | null;
    rpe: number | null;
  }>;
}

export interface PersonalRecordDTO {
  exerciseId: string;
  exerciseName: string;
  kind: PrKind;
  value: number;
  weightKg: number | null;
  reps: number | null;
  sessionId: string;
  achievedAt: string;
}

export interface ExerciseDTO {
  id: string;
  name: string;
  primaryMuscle: string;
  secondaryMuscles: string[];
  muscleGroup: MuscleGroup;
  equipment: string;
  category: string;
  trackingType: TrackingType;
  level: string | null;
  force: string | null;
  mechanic: string | null;
  isCustom: boolean;
  image: string | null;
  images?: string[];
  instructions?: string[];
  /** The built-in cardio activity this entry stands for. */
  activity?: ActivityKey;
}

export interface WeeklyScheduleDayDTO {
  dayOfWeek: string;
  /** The first planned routine (what older readers use), or null. */
  routineId: string | null;
  routineName: string | null;
  /** The day's routines in order (at most two), with their kind and rough length in minutes. */
  routines: Array<{ id: string; name: string; kind: RoutineKind; minutes: number }>;
  isRestDay: boolean;
}
