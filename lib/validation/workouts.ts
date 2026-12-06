import { z } from "zod";
import { boundedInt, boundedNumber, objectId, weekdayKey, weightUnit } from "@/lib/validation/common";
import { EQUIPMENT, EXERCISE_CATEGORIES, MUSCLE_GROUPS, PRIMARY_MUSCLES, SET_TYPES, TRACKING_TYPES } from "@/lib/workouts/taxonomy";
import { CARDIO_LIMITS as C, isEffortValue } from "@/lib/workouts/cardio-limits";
import { ACTIVITY_KEYS } from "@/lib/workouts/activities";
import { MAX_SESSIONS_PER_DAY } from "@/lib/workouts/week-plan";

const setType = z.enum(SET_TYPES);
const isoDate = z.string().datetime({ offset: true });

const nullableInt = (min: number, max: number) => boundedInt(min, max).nullable().optional().default(null);
const nullableNumber = (min: number, max: number) => boundedNumber(min, max).nullable().optional().default(null);
// Cardio values have no default: a gym set sends none and stores none.
const optionalInt = (min: number, max: number) => boundedInt(min, max).nullable().optional();
const optionalNumber = (min: number, max: number) => boundedNumber(min, max).nullable().optional();

/** Session effort: 1 to 10 in halves. */
export const effortValue = z.number().refine(isEffortValue, "Effort is a number from 1 to 10, in halves");

/** Heart rate, power and climb of a cardio set, and its targets. */
const cardioSetFields = {
  avgHr: optionalInt(C.heartRate.min, C.heartRate.max),
  maxHr: optionalInt(C.heartRate.min, C.heartRate.max),
  avgPowerW: optionalInt(C.powerW.min, C.powerW.max),
  elevationGainM: optionalInt(C.elevationGainM.min, C.elevationGainM.max),
  targetZone: optionalInt(C.zone.min, C.zone.max),
  targetDistanceM: optionalNumber(C.distanceM.min, C.distanceM.max),
};

// ----- Routines -------------------------------------------------------------

export const routineSetSchema = z.object({
  type: setType.optional().default("working"),
  repMin: nullableInt(0, 1000),
  repMax: nullableInt(0, 1000),
  targetWeightKg: nullableNumber(0, 2000),
  targetDurationSec: nullableInt(0, 86_400),
  targetRpe: nullableNumber(1, 10),
  targetZone: cardioSetFields.targetZone,
  targetDistanceM: cardioSetFields.targetDistanceM,
});

export const routineExerciseSchema = z.object({
  id: objectId.optional(),
  exerciseId: objectId,
  unit: weightUnit.optional(),
  restSec: nullableInt(0, 3600),
  notes: z.string().trim().max(500).optional().default(""),
  supersetGroup: nullableInt(1, 50),
  sets: z.array(routineSetSchema).max(30),
});

export const routineCreateSchema = z.object({
  name: z.string().trim().min(1, "Give the routine a name").max(80),
  notes: z.string().trim().max(1000).optional(),
  exercises: z.array(routineExerciseSchema).max(40).optional(),
  /** Create from a built-in template. */
  templateId: z.string().max(60).optional(),
  /** Create from a finished session ("save as routine"). */
  fromSessionId: objectId.optional(),
});

export const routineUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  notes: z.string().trim().max(1000).optional(),
  exercises: z.array(routineExerciseSchema).max(40).optional(),
});

// ----- Sessions -------------------------------------------------------------

export const sessionSetSchema = z.object({
  id: objectId.optional(),
  type: setType.optional().default("working"),
  weightKg: nullableNumber(0, 2000),
  reps: nullableInt(0, 1000),
  durationSec: nullableInt(0, 86_400),
  distanceM: nullableNumber(0, 1_000_000),
  rpe: nullableNumber(1, 10),
  done: z.boolean().optional().default(false),
  doneAt: isoDate.nullable().optional().default(null),
  targetRepMin: nullableInt(0, 1000),
  targetRepMax: nullableInt(0, 1000),
  targetWeightKg: nullableNumber(0, 2000),
  targetDurationSec: nullableInt(0, 86_400),
  ...cardioSetFields,
});

export const sessionExerciseSchema = z.object({
  id: objectId.optional(),
  exerciseId: objectId,
  unit: weightUnit.optional(),
  restSec: nullableInt(0, 3600),
  notes: z.string().trim().max(500).optional().default(""),
  supersetGroup: nullableInt(1, 50),
  sets: z.array(sessionSetSchema).max(40),
});

export const sessionStartSchema = z.object({
  routineId: objectId.optional(),
  /** Start a new session with the same exercises as a past one. */
  repeatSessionId: objectId.optional(),
  name: z.string().trim().max(80).optional(),
  /** Only for logging a workout that already happened. */
  startedAt: isoDate.optional(),
});

export const sessionSaveSchema = z.object({
  version: boundedInt(0, 1_000_000),
  name: z.string().trim().min(1).max(80).optional(),
  notes: z.string().trim().max(1000).optional(),
  exercises: z.array(sessionExerciseSchema).max(40).optional(),
  startedAt: isoDate.optional(),
  /** For completed sessions and past workouts: how long it took. */
  durationSec: boundedInt(0, 86_400).optional(),
  /** The user's effort for the whole session (null clears it). */
  effort: effortValue.nullable().optional(),
});

export const sessionFinishSchema = sessionSaveSchema.extend({
  endedAt: isoDate.optional(),
});

/** Longest session the cardio log takes: what calories credit at most (12 hours). */
export const CARDIO_LOG_MAX_SECONDS = 12 * 60 * 60;

/**
 * A cardio session that already happened, logged in one request (the "Add
 * cardio" form, a confirmed Coach card). One activity, one continuous piece.
 */
export const cardioLogSchema = z
  .object({
    activity: z.enum(ACTIVITY_KEYS),
    /** When it ended; now when absent. */
    endedAt: isoDate.optional(),
    durationSec: boundedInt(60, CARDIO_LOG_MAX_SECONDS),
    distanceM: optionalNumber(C.distanceM.min, C.distanceM.max),
    effort: effortValue.nullable().optional(),
    avgHr: cardioSetFields.avgHr,
    maxHr: cardioSetFields.maxHr,
    avgPowerW: cardioSetFields.avgPowerW,
    elevationGainM: cardioSetFields.elevationGainM,
    notes: z.string().trim().max(1000).optional(),
    /** Made by the form for each set of values, so a retry after a lost answer finds the session instead of adding a second. */
    requestId: objectId.optional(),
  })
  .refine((log) => log.avgHr == null || log.maxHr == null || log.maxHr >= log.avgHr, {
    message: "The maximum heart rate cannot be below the average",
    path: ["maxHr"],
  });

export const sessionListQuerySchema = z.object({
  cursor: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  exerciseId: objectId.optional(),
});

// ----- Exercises ------------------------------------------------------------

export const customExerciseSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
  primaryMuscle: z.enum(PRIMARY_MUSCLES),
  secondaryMuscles: z.array(z.enum(PRIMARY_MUSCLES)).max(6).optional().default([]),
  equipment: z.enum(EQUIPMENT),
  category: z.enum(EXERCISE_CATEGORIES).optional().default("strength"),
  trackingType: z.enum(TRACKING_TYPES).optional(),
  instructions: z.array(z.string().trim().min(1).max(500)).max(15).optional().default([]),
});

export const customExerciseUpdateSchema = customExerciseSchema.partial();

export const exerciseFilterSchema = z.object({
  muscleGroup: z.enum(MUSCLE_GROUPS).optional(),
});

// ----- Weekly schedule ------------------------------------------------------

export const weeklyScheduleSchema = z.object({
  days: z
    .array(
      z
        .object({
          dayOfWeek: weekdayKey,
          // Up to two routines, in order. An older page sends one `routineId` instead; it still works.
          routineIds: z.array(objectId).max(MAX_SESSIONS_PER_DAY).optional(),
          routineId: objectId.nullable().optional(),
          isRestDay: z.boolean(),
        })
        // Both shapes go through to `setWeeklySchedule`, which treats the older one with care.
        .refine(
          (day) => !day.routineIds || new Set(day.routineIds).size === day.routineIds.length,
          "A routine can be planned once a day"
        )
    )
    .length(7)
    .refine((days) => new Set(days.map((day) => day.dayOfWeek)).size === 7, "Each weekday must appear once"),
});

export type RoutineExerciseInput = z.infer<typeof routineExerciseSchema>;
export type SessionExerciseInput = z.infer<typeof sessionExerciseSchema>;
export type SessionSaveInput = z.infer<typeof sessionSaveSchema>;
export type SessionFinishInput = z.infer<typeof sessionFinishSchema>;
export type CardioLogInput = z.infer<typeof cardioLogSchema>;
