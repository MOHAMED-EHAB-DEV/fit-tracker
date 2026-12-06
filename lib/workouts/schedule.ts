import "server-only";
import mongoose from "mongoose";
import { getDb } from "@/lib/db/mongoose";
import User from "@/lib/db/models/User";
import Routine from "@/lib/db/models/Routine";
import WorkoutSession from "@/lib/db/models/WorkoutSession";
import { badRequest } from "@/lib/api/errors";
import { ensureWorkoutsMigrated } from "@/lib/workouts/migrate";
import { MAX_SESSIONS_PER_DAY, storedRoutineIds } from "@/lib/workouts/week-plan";
import { addDays, daysBetween, localDateString, orderedWeekdays, weekStartOf, type WeekdayKey } from "@/lib/time";
import { historySessionLoad, routineFacts, weekHints, type SessionFacts, type WeekHint } from "@/lib/training/rules";
import type { WeeklyScheduleDayDTO } from "@/lib/workouts/types";

/** What the week rules read of a routine (never notes, never anything of a route). */
export const ROUTINE_FACT_FIELDS =
  "name exercises.trackingType exercises.muscleGroup exercises.restSec exercises.activity exercises.sets.type exercises.sets.targetDurationSec exercises.sets.targetZone exercises.sets.targetDistanceM";

/** How many of a routine's latest finished sessions its usual load is taken from, and how far back. */
const USUAL_LOAD_SESSIONS = 4;
const USUAL_LOAD_DAYS = 56;

interface LoadedWeek {
  days: WeeklyScheduleDayDTO[];
  /** Each day's planned sessions as the week rules read them, in the same order as `days`. */
  facts: SessionFacts[][];
}

async function loadWeek(userId: string, weekStartDay: WeekdayKey): Promise<LoadedWeek> {
  await getDb();
  await ensureWorkoutsMigrated(userId);

  const user = await User.findById(userId).select("weeklyRoutine").lean();
  const stored = user?.weeklyRoutine || [];
  const ids = Array.from(new Set(stored.flatMap(storedRoutineIds))).filter((id) => mongoose.isValidObjectId(id));
  const routines = await Routine.find({ _id: { $in: ids }, userId, archivedAt: null }).select(ROUTINE_FACT_FIELDS).lean();
  const byId = new Map(routines.map((routine) => [String(routine._id), routine]));

  const facts: SessionFacts[][] = [];
  const days = orderedWeekdays(weekStartDay).map((dayOfWeek) => {
    const day = stored.find((entry) => entry.dayOfWeek === dayOfWeek);
    // An archived or deleted routine drops out; the day keeps the others.
    const planned = (day ? storedRoutineIds(day) : [])
      .map((id) => byId.get(id))
      .filter((routine): routine is NonNullable<typeof routine> => Boolean(routine))
      .slice(0, MAX_SESSIONS_PER_DAY);
    const dayFacts = planned.map((routine) => routineFacts(routine));
    facts.push(dayFacts);
    return {
      dayOfWeek,
      routineId: planned[0] ? String(planned[0]._id) : null,
      routineName: planned[0]?.name ?? null,
      routines: planned.map((routine, index) => ({
        id: String(routine._id),
        name: routine.name,
        kind: dayFacts[index].kind,
        minutes: dayFacts[index].minutes,
      })),
      // A day with no routine and no explicit choice is shown as unplanned, not rest.
      isRestDay: Boolean(day?.isRestDay) && planned.length === 0,
    };
  });
  return { days, facts };
}

/**
 * The weekly schedule: up to two routines (or rest) for each weekday. Days
 * point at routines by id, so renaming a routine never breaks the plan.
 */
export async function getWeeklySchedule(userId: string, weekStartDay: WeekdayKey): Promise<WeeklyScheduleDayDTO[]> {
  return (await loadWeek(userId, weekStartDay)).days;
}

/**
 * The load of each of the four weeks before `weekStart` (oldest first), from
 * finished sessions; a session with no stored load counts as the rules
 * estimate it. Empty when the account has no finished session before those
 * four weeks: a newer account has nothing to compare a plan with yet.
 */
export async function recentWeeklyLoads(userId: string, weekStart: string): Promise<number[]> {
  await getDb();
  const from = addDays(weekStart, -28);
  const older = await WorkoutSession.exists({ userId, status: "completed", localDate: { $lt: from } });
  if (!older) return [];
  const sessions = await WorkoutSession.find({
    userId,
    status: "completed",
    localDate: { $gte: from, $lt: weekStart },
  })
    .select("localDate durationSec totals.load totals.cardioSec")
    .lean();
  const weeks = [0, 0, 0, 0];
  for (const session of sessions) {
    const index = Math.floor(daysBetween(from, session.localDate) / 7);
    if (index < 0 || index > 3) continue;
    weeks[index] += historySessionLoad({
      load: session.totals?.load,
      durationSec: session.durationSec,
      cardioSec: session.totals?.cardioSec,
    });
  }
  return weeks;
}

/**
 * Each routine's usual load: the average of its latest finished sessions (up
 * to four, in the last eight weeks), each as the load rule reads history. A
 * routine with none is missing from the map and keeps its planned estimate,
 * so a plan is compared with the weeks before on the same scale.
 */
export async function usualRoutineLoads(userId: string, routineIds: string[], today: string): Promise<Map<string, number>> {
  const usual = new Map<string, number>();
  if (routineIds.length === 0) return usual;
  await getDb();
  const sessions = await WorkoutSession.find({
    userId,
    status: "completed",
    routineId: { $in: routineIds.map((id) => new mongoose.Types.ObjectId(id)) },
    localDate: { $gte: addDays(today, -USUAL_LOAD_DAYS) },
  })
    .sort({ startedAt: -1 })
    .select("routineId durationSec totals.load totals.cardioSec")
    .lean();
  const byRoutine = new Map<string, number[]>();
  for (const session of sessions) {
    const id = String(session.routineId);
    const loads = byRoutine.get(id) ?? [];
    if (loads.length >= USUAL_LOAD_SESSIONS) continue;
    loads.push(historySessionLoad({ load: session.totals?.load, durationSec: session.durationSec, cardioSec: session.totals?.cardioSec }));
    byRoutine.set(id, loads);
  }
  for (const [id, loads] of byRoutine) usual.set(id, Math.round(loads.reduce((sum, load) => sum + load, 0) / loads.length));
  return usual;
}

/** The schedule and its hints ("Usually better: ..."), for the Train tab. */
export async function getWeekPlan(
  userId: string,
  weekStartDay: WeekdayKey,
  timezone: string
): Promise<{ days: WeeklyScheduleDayDTO[]; hints: WeekHint[] }> {
  const today = localDateString(new Date(), timezone);
  const weekStart = weekStartOf(today, weekStartDay);
  const [week, loads] = await Promise.all([loadWeek(userId, weekStartDay), recentWeeklyLoads(userId, weekStart)]);
  // The load rule compares like with like: a planned routine counts what it usually loads.
  const usual =
    loads.length > 0
      ? await usualRoutineLoads(userId, Array.from(new Set(week.days.flatMap((day) => day.routines.map((item) => item.id)))), today)
      : new Map<string, number>();
  const hints = weekHints(
    week.days.map((day, index) => ({
      dayOfWeek: day.dayOfWeek as WeekdayKey,
      sessions: week.facts[index].map((facts, position) => {
        const load = usual.get(day.routines[position].id);
        return load === undefined ? facts : { ...facts, load };
      }),
    })),
    loads
  );
  return { days: week.days, hints };
}

export interface ScheduleDayInput {
  dayOfWeek: string;
  isRestDay: boolean;
  /** The day's routines in order (at most two). */
  routineIds?: string[];
  /** The older single routine, read when `routineIds` is not given. */
  routineId?: string | null;
}

/**
 * Saves the week. Each day keeps up to two routines; the first also stays in
 * `routineId` for older readers. An older page sends the whole week with one
 * `routineId` per day (the first session, all it knows about): a day it sends
 * unchanged keeps its stored second session.
 */
export async function setWeeklySchedule(userId: string, days: ScheduleDayInput[]): Promise<void> {
  await getDb();
  const olderShape = days.some((day) => !day.routineIds);
  const stored = olderShape ? ((await User.findById(userId).select("weeklyRoutine").lean())?.weeklyRoutine ?? []) : [];
  // Second sessions kept from the stored week, by day: dropped quietly there if they are gone, never a reason to refuse.
  const kept = new Map<number, string[]>();
  let idsByDay = days.map((day, index) => {
    if (day.routineIds) return day.routineIds;
    if (!day.routineId) return [];
    const storedDay = stored.find((entry) => entry.dayOfWeek === day.dayOfWeek);
    const storedIds = storedDay ? storedRoutineIds(storedDay) : [];
    if (storedIds[0] !== day.routineId || storedIds.length < 2) return [day.routineId];
    kept.set(index, storedIds.slice(1, MAX_SESSIONS_PER_DAY));
    return storedIds.slice(0, MAX_SESSIONS_PER_DAY);
  });
  for (const ids of idsByDay) {
    if (ids.length > MAX_SESSIONS_PER_DAY) throw badRequest(`At most ${MAX_SESSIONS_PER_DAY} sessions a day`);
    if (new Set(ids).size !== ids.length) throw badRequest("A routine can be planned once a day");
    if (ids.some((id) => !mongoose.isValidObjectId(id))) throw badRequest("One of the routines no longer exists");
  }
  const routines = await Routine.find({ _id: { $in: Array.from(new Set(idsByDay.flat())) }, userId, archivedAt: null })
    .select("name exercises.muscleGroup")
    .lean();
  const found = new Set(routines.map((routine) => String(routine._id)));
  idsByDay = idsByDay.map((ids, index) => ids.filter((id) => found.has(id) || !kept.get(index)?.includes(id)));
  // A routine the request itself names must still exist.
  if (idsByDay.some((ids) => ids.some((id) => !found.has(id)))) throw badRequest("One of the routines no longer exists");
  const byId = new Map(routines.map((routine) => [String(routine._id), routine]));

  const weeklyRoutine = days.map((day, index) => {
    const planned = idsByDay[index]
      .map((id) => byId.get(id))
      .filter((routine): routine is NonNullable<typeof routine> => Boolean(routine));
    return {
      dayOfWeek: day.dayOfWeek,
      workoutName:
        planned.length > 0 ? planned.map((routine) => routine.name).join(" + ") : day.isRestDay ? "Rest" : "Unplanned",
      isRestDay: planned.length === 0 && day.isRestDay,
      targetMuscleGroups: Array.from(
        new Set(planned.flatMap((routine) => routine.exercises.map((exercise) => exercise.muscleGroup as string)))
      ),
      // The first routine also stays in `routineId`, so an older page reading only that keeps working.
      routineId: planned[0] ? new mongoose.Types.ObjectId(String(planned[0]._id)) : null,
      routineIds: planned.map((routine) => new mongoose.Types.ObjectId(String(routine._id))),
    };
  });

  await User.updateOne({ _id: userId }, { $set: { weeklyRoutine } }, { runValidators: true });
}
