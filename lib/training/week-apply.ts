import "server-only";
import { getDb } from "@/lib/db/mongoose";
import Routine from "@/lib/db/models/Routine";
import User from "@/lib/db/models/User";
import WorkoutSession from "@/lib/db/models/WorkoutSession";
import { badRequest } from "@/lib/api/errors";
import { ageFromProfile } from "@/lib/fitness/targets";
import type { WeightUnit } from "@/lib/fitness/units";
import type { WeekHistorySummary, WeekPromptContext } from "@/lib/gemini/week-prompt";
import { markGuideSignal } from "@/lib/guide/progress";
import { addDays, daysBetween, localDateString, WEEKDAY_KEYS, weekStartOf, type WeekdayKey } from "@/lib/time";
import { blockById, cardioBlockSets, gymBlockTemplate, type BlockInfo, type CardioBlockKey } from "@/lib/training/blocks";
import { routineKind } from "@/lib/training/load";
import { historySessionLoad, routineFacts } from "@/lib/training/rules";
import type { WeekRoutine } from "@/lib/training/week-builder";
import type { WeekApplyInput } from "@/lib/validation/training";
import { isSetLogged } from "@/lib/workouts/calc";
import { availableCardioActivities } from "@/lib/workouts/cardio-catalog";
import { createRoutine, templateExerciseInputs } from "@/lib/workouts/routines";
import {
  getWeekPlan,
  recentWeeklyLoads,
  ROUTINE_FACT_FIELDS,
  setWeeklySchedule,
  usualRoutineLoads,
} from "@/lib/workouts/schedule";
import type { RoutineExerciseInput } from "@/lib/validation/workouts";

/** At most this many of the user's routines go to the Coach (the most recently changed). */
const MAX_PROMPT_ROUTINES = 40;

const RIDE_ACTIVITIES: ReadonlySet<string> = new Set(["ride_outdoor", "ride_indoor"]);

/**
 * What the Coach's week is built from: the user's routines with their facts,
 * the last four weeks (sessions per kind, the load of each week, the longest
 * ride) and the profile summary. Totals only: no notes, no route. A routine
 * done lately counts at its usual load, as on the Train tab, so a proposal's
 * load hint reads like the week plan's. The load hint compares with the four
 * weeks only once the account is older than them (`recentWeeklyLoads`); the
 * Coach always gets the four weeks' numbers.
 */
export async function loadWeekInputs(
  userId: string,
  weekStartDay: WeekdayKey,
  timezone: string
): Promise<{ routines: WeekRoutine[]; recentWeeklyLoads: number[]; history: WeekHistorySummary; profile: WeekPromptContext["profile"] }> {
  await getDb();
  const today = localDateString(new Date(), timezone);
  const weekStart = weekStartOf(today, weekStartDay);
  const [routines, loads, sessions, user] = await Promise.all([
    Routine.find({ userId, archivedAt: null })
      .sort({ updatedAt: -1 })
      .limit(MAX_PROMPT_ROUTINES)
      .select(`${ROUTINE_FACT_FIELDS} blockKey`)
      .lean(),
    recentWeeklyLoads(userId, weekStart),
    WorkoutSession.find({ userId, status: "completed", localDate: { $gte: addDays(weekStart, -28), $lt: weekStart } })
      .select(
        "localDate durationSec totals.load totals.cardioSec exercises.trackingType exercises.activity exercises.sets.done exercises.sets.durationSec exercises.sets.distanceM"
      )
      .lean(),
    User.findById(userId)
      .select("fitnessProfile.goal fitnessProfile.age fitnessProfile.birthDate fitnessProfile.sex fitnessProfile.weightKg fitnessProfile.activityLevel")
      .lean(),
  ]);

  const from = addDays(weekStart, -28);
  const sessionsByKind = { gym: 0, cardio: 0, mixed: 0 };
  const weeklyLoads = [0, 0, 0, 0];
  let longestRideSec = 0;
  for (const session of sessions) {
    sessionsByKind[routineKind(session.exercises ?? [])] += 1;
    const week = Math.floor(daysBetween(from, session.localDate) / 7);
    if (week >= 0 && week <= 3) {
      weeklyLoads[week] += historySessionLoad({ load: session.totals?.load, durationSec: session.durationSec, cardioSec: session.totals?.cardioSec });
    }
    // The ride: the logged time of the session's ride exercises (a run or a walk in it does not count).
    let rideSec = 0;
    for (const exercise of session.exercises ?? []) {
      if (exercise.trackingType !== "cardio" || !exercise.activity || !RIDE_ACTIVITIES.has(exercise.activity)) continue;
      for (const set of exercise.sets ?? []) if (isSetLogged(set, "cardio")) rideSec += set.durationSec ?? 0;
    }
    longestRideSec = Math.max(longestRideSec, rideSec);
  }
  const profile = user?.fitnessProfile;
  const age = profile && (profile.birthDate || profile.age) ? ageFromProfile(profile) : null;
  const usual =
    loads.length > 0
      ? await usualRoutineLoads(userId, routines.map((routine) => String(routine._id)), today)
      : new Map<string, number>();

  return {
    routines: routines.map((routine) => {
      const id = String(routine._id);
      const facts = routineFacts({
        name: routine.name,
        exercises: (routine.exercises ?? []).map((exercise) => ({
          trackingType: exercise.trackingType,
          muscleGroup: exercise.muscleGroup,
          restSec: exercise.restSec,
          activity: exercise.activity,
          sets: exercise.sets ?? [],
        })),
      });
      return {
        id,
        facts: usual.has(id) ? { ...facts, load: usual.get(id)! } : facts,
        ...(routine.blockKey ? { blockKey: routine.blockKey } : {}),
      };
    }),
    recentWeeklyLoads: loads,
    history: { sessionsByKind, weeklyLoads: weeklyLoads.map(Math.round), longestRideMinutes: Math.round(longestRideSec / 60) },
    profile: {
      goal: profile?.goal ?? null,
      age: age && Number.isFinite(age) && age > 0 ? age : null,
      sex: profile?.sex ?? null,
      weightKg: profile?.weightKg ?? null,
      activityLevel: profile?.activityLevel ?? null,
    },
  };
}

/**
 * The exercises of a block's routine: one cardio exercise, or a gym template
 * resolved by name, with the names the exercise list does not have (left out,
 * as when a routine is made from a template).
 */
async function blockExercises(block: BlockInfo, unit: WeightUnit): Promise<{ exercises: RoutineExerciseInput[]; skipped: string[] }> {
  if (block.kind === "cardio") {
    const entry = block.activity ? (await availableCardioActivities()).get(block.activity) : undefined;
    if (!entry) throw badRequest("That activity is not available");
    const { restSec, sets } = cardioBlockSets(block.key as CardioBlockKey);
    const exercises: RoutineExerciseInput[] = [
      {
        exerciseId: entry.exerciseId,
        unit,
        restSec,
        notes: block.summary,
        supersetGroup: null,
        sets: sets.map((set) => ({
          type: set.type,
          repMin: null,
          repMax: null,
          targetWeightKg: null,
          targetDurationSec: set.targetDurationSec,
          targetRpe: null,
          targetZone: set.targetZone,
          targetDistanceM: null,
        })),
      },
    ];
    return { exercises, skipped: [] };
  }
  const template = gymBlockTemplate(block.key);
  if (!template) throw badRequest("That session is not available");
  const { inputs, skipped } = await templateExerciseInputs(template.exercises, unit);
  if (inputs.length === 0) throw badRequest(`None of the exercises of "${block.name}" are in the exercise list`);
  return { exercises: inputs, skipped };
}

/**
 * Creates the routine made from a block. A routine keeps its block's id
 * (`blockKey`) until it is archived, so applying a week again finds it
 * (renamed or edited, it is still the one) instead of adding another; when a
 * second request created it a moment ago, the unique index keeps one and this
 * answers with that one.
 */
async function createBlockRoutine(userId: string, block: BlockInfo, exercises: RoutineExerciseInput[], unit: WeightUnit): Promise<string> {
  const find = () => Routine.findOne({ userId, blockKey: block.id, archivedAt: null }).select("_id").lean();
  try {
    const { routine } = await createRoutine(userId, { name: block.name, notes: block.summary, exercises, blockKey: block.id }, unit);
    return routine.id;
  } catch (err) {
    // Another request created it a moment ago: the unique index kept one.
    if ((err as { code?: number })?.code === 11000) {
      const created = await find();
      if (created) return String(created._id);
    }
    throw err;
  }
}

/**
 * "Apply week": checks the (possibly edited) proposal again, creates the
 * routines its blocks need that do not exist yet, and saves the plan for all
 * seven days (a day without a session becomes a rest day). Safe to repeat.
 * Answers with the saved week and the names of exercises left out of a new
 * routine because the exercise list does not have them.
 */
export async function applyWeek(
  actor: { userId: string; weekStartDay: WeekdayKey; timezone: string; weightUnit: WeightUnit },
  input: WeekApplyInput
) {
  await getDb();
  const { userId } = actor;

  // Everything is checked, and every new routine's exercises found, before anything is created.
  const blocks = new Map<string, BlockInfo>();
  const routineIds = new Set<string>();
  for (const day of input.days) {
    for (const entry of day.entries) {
      if (entry.type === "routine") {
        routineIds.add(entry.id);
        continue;
      }
      const block = blockById(entry.id);
      if (!block) throw badRequest("One of the sessions is not available");
      blocks.set(block.id, block);
    }
  }
  if (routineIds.size > 0) {
    const owned = await Routine.countDocuments({ _id: { $in: [...routineIds] }, userId, archivedAt: null });
    if (owned !== routineIds.size) throw badRequest("One of the routines is no longer available");
  }
  const needed = [...blocks.values()];
  if (needed.some((block) => block.kind === "cardio")) {
    const activities = await availableCardioActivities();
    if (needed.some((block) => block.kind === "cardio" && (!block.activity || !activities.has(block.activity)))) {
      throw badRequest("That activity is not available");
    }
  }

  const made =
    needed.length > 0
      ? await Routine.find({ userId, blockKey: { $in: needed.map((block) => block.id) }, archivedAt: null }).select("_id blockKey").lean()
      : [];
  const routineForBlock = new Map(made.map((routine) => [routine.blockKey!, String(routine._id)]));
  const toCreate: Array<{ block: BlockInfo; exercises: RoutineExerciseInput[] }> = [];
  const skipped = new Set<string>();
  for (const block of needed) {
    if (routineForBlock.has(block.id)) continue;
    const resolved = await blockExercises(block, actor.weightUnit);
    toCreate.push({ block, exercises: resolved.exercises });
    for (const name of resolved.skipped) skipped.add(name);
  }

  for (const { block, exercises } of toCreate) {
    routineForBlock.set(block.id, await createBlockRoutine(userId, block, exercises, actor.weightUnit));
  }

  const byDay = new Map(input.days.map((day) => [day.dayOfWeek, day.entries]));
  await setWeeklySchedule(
    userId,
    WEEKDAY_KEYS.map((dayOfWeek) => {
      // A block and the routine made from it are the same session: planned once.
      const ids = Array.from(
        new Set((byDay.get(dayOfWeek) ?? []).map((entry) => (entry.type === "routine" ? entry.id : routineForBlock.get(entry.id)!)))
      );
      return { dayOfWeek, routineIds: ids, isRestDay: ids.length === 0 };
    })
  );

  await markGuideSignal(userId, "coach-week").catch((err) => console.error("[training/week/apply] guide", err));
  return { ...(await getWeekPlan(userId, actor.weekStartDay, actor.timezone)), skipped: [...skipped] };
}
