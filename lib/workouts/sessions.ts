import "server-only";
import mongoose from "mongoose";
import { getDb } from "@/lib/db/mongoose";
import WorkoutSession, {
  type ISessionExercise,
  type ISessionSet,
  type IWorkoutSession,
} from "@/lib/db/models/WorkoutSession";
import Routine from "@/lib/db/models/Routine";
import User from "@/lib/db/models/User";
import { badRequest, conflict, notFound } from "@/lib/api/errors";
import { loadExerciseSnapshots, type ExerciseSnapshot } from "@/lib/workouts/exercises";
import { toSessionDTO, toSessionSummaryDTO } from "@/lib/workouts/mappers";
import {
  computeTotals,
  estimateOneRepMaxKg,
  isSetLogged,
  MAX_CONTINUOUS_SECONDS,
  plausibleDurationSec,
} from "@/lib/workouts/calc";
import { computeSessionTotals, type TrainingProfile } from "@/lib/workouts/totals";
import { ageFromProfile } from "@/lib/fitness/targets";
import { effectiveMaxHr } from "@/lib/training/zones";
import { recomputeExerciseRecords } from "@/lib/workouts/records";
import { recomputeRoutineStats } from "@/lib/workouts/routine-stats";
import { ensureWorkoutsMigrated } from "@/lib/workouts/migrate";
import { availableCardioActivities } from "@/lib/workouts/cardio-catalog";
import { activityOf } from "@/lib/workouts/activities";
import type { SessionSource } from "@/lib/workouts/cardio-limits";
import { recomputeDays } from "@/lib/fitness/daily-log";
import { deleteTrackForSession } from "@/lib/tracks/delete";
import { localDateString, localWeekdayKey } from "@/lib/time";
import type { WeightUnit } from "@/lib/fitness/units";
import type {
  PreviousPerformanceDTO,
  PrKind,
  SessionDTO,
  SessionSummaryDTO,
} from "@/lib/workouts/types";
import type { CardioLogInput, SessionExerciseInput, SessionFinishInput, SessionSaveInput } from "@/lib/validation/workouts";

export interface Actor {
  userId: string;
  timezone: string;
  weightUnit: WeightUnit;
}

type SessionSetData = Omit<ISessionSet, "_id"> & { _id?: mongoose.Types.ObjectId };
type SessionExerciseData = Omit<ISessionExercise, "_id" | "sets"> & {
  _id?: mongoose.Types.ObjectId;
  sets: SessionSetData[];
};

const MAX_SESSION_SECONDS = 6 * 60 * 60;
const MAX_BACKDATE_MS = 3 * 365 * 24 * 60 * 60 * 1000;

/**
 * How long a session may last before it counts as left open: 6 hours, as
 * always, unless its logged cardio is longer than 5 hours; then the cardio
 * time plus one hour, up to the 12 hours calories credit. A short warm-up on
 * the treadmill keeps a gym workout's 6-hour limit.
 */
function maxSessionSecondsFor(exercises: ReadonlyArray<{ trackingType: string; sets: ReadonlyArray<ISessionSet | SessionSetData> }>): number {
  let cardioSec = 0;
  for (const exercise of exercises) {
    if (exercise.trackingType !== "cardio") continue;
    for (const set of exercise.sets) {
      if (isSetLogged(set, "cardio")) cardioSec += set.durationSec ?? 0;
    }
  }
  return Math.min(MAX_CONTINUOUS_SECONDS, Math.max(MAX_SESSION_SECONDS, cardioSec + 60 * 60));
}

type CardioSetValues = Pick<ISessionSet, "avgHr" | "maxHr" | "avgPowerW" | "elevationGainM" | "targetZone" | "targetDistanceM">;
const CARDIO_SET_KEYS = ["avgHr", "maxHr", "avgPowerW", "elevationGainM", "targetZone", "targetDistanceM"] as const;

/** The cardio values that hold a number. Gym sets have none, so nothing new is stored for them. */
function cardioValuesOf(set: Partial<Record<(typeof CARDIO_SET_KEYS)[number], number | null | undefined>>): CardioSetValues {
  const values: CardioSetValues = {};
  for (const key of CARDIO_SET_KEYS) {
    const value = set[key];
    if (typeof value === "number" && Number.isFinite(value)) values[key] = value;
  }
  return values;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function buildExercises(
  inputs: SessionExerciseInput[],
  snapshots: Map<string, ExerciseSnapshot>,
  defaultUnit: WeightUnit
): SessionExerciseData[] {
  const now = new Date();
  return inputs.map((input) => {
    const snapshot = snapshots.get(input.exerciseId);
    if (!snapshot) throw badRequest("One of the exercises is no longer available");
    return {
      ...(input.id ? { _id: new mongoose.Types.ObjectId(input.id) } : {}),
      exerciseId: new mongoose.Types.ObjectId(snapshot.exerciseId),
      name: snapshot.name,
      primaryMuscle: snapshot.primaryMuscle,
      muscleGroup: snapshot.muscleGroup,
      trackingType: snapshot.trackingType,
      unit: input.unit || defaultUnit,
      restSec: input.restSec ?? null,
      notes: input.notes || "",
      supersetGroup: input.supersetGroup ?? null,
      metValue: snapshot.metValue,
      ...(snapshot.activity ? { activity: snapshot.activity } : {}),
      sets: input.sets.map((set) => ({
        ...(set.id ? { _id: new mongoose.Types.ObjectId(set.id) } : {}),
        type: set.type,
        weightKg: set.weightKg ?? null,
        reps: set.reps ?? null,
        durationSec: set.durationSec ?? null,
        distanceM: set.distanceM ?? null,
        rpe: set.rpe ?? null,
        done: Boolean(set.done),
        doneAt: set.done ? (set.doneAt ? new Date(set.doneAt) : now) : null,
        targetRepMin: set.targetRepMin ?? null,
        targetRepMax: set.targetRepMax ?? null,
        targetWeightKg: set.targetWeightKg ?? null,
        targetDurationSec: set.targetDurationSec ?? null,
        prKinds: [] as PrKind[],
        ...cardioValuesOf(set),
      })),
    };
  });
}

/** History records what was done, not what was planned: only logged sets are kept. */
function loggedOnly(exercises: SessionExerciseData[]): SessionExerciseData[] {
  return exercises
    .map((exercise) => ({
      ...exercise,
      sets: exercise.sets.filter((set) => isSetLogged(set, exercise.trackingType)),
    }))
    .filter((exercise) => exercise.sets.length > 0);
}

function assertPlausibleStart(startedAt: Date): void {
  const now = Date.now();
  if (Number.isNaN(startedAt.getTime())) throw badRequest("That start time is not valid");
  if (startedAt.getTime() > now + 5 * 60_000) throw badRequest("A workout cannot start in the future");
  if (now - startedAt.getTime() > MAX_BACKDATE_MS) throw badRequest("That date is too far in the past");
}

/**
 * The stored totals of a finished session (lib/workouts/totals.ts). The
 * cardio totals are written only when they have a value, so a gym workout's
 * totals are stored exactly as before.
 */
export function totalsFor(
  exercises: SessionExerciseData[],
  durationSec: number | null,
  profile: TrainingProfile,
  effort: number | null = null
) {
  const totals = computeSessionTotals(exercises, { durationSec, effort, profile });
  return {
    volumeKg: totals.volumeKg,
    completedSets: totals.completedSets,
    totalSets: totals.totalSets,
    reps: totals.reps,
    calories: totals.calories,
    prCount: 0,
    ...(totals.distanceM > 0 ? { distanceM: totals.distanceM } : {}),
    ...(totals.cardioSec > 0 ? { cardioSec: totals.cardioSec } : {}),
    ...(totals.load != null ? { load: totals.load } : {}),
  };
}

/** Body weight, maximum heart rate (own or estimated from age) and FTP: what calories and load need. */
export async function trainingProfileOf(userId: string): Promise<TrainingProfile> {
  const user = await User.findById(userId)
    .select("fitnessProfile.weightKg fitnessProfile.age fitnessProfile.birthDate fitnessProfile.maxHr fitnessProfile.ftpW")
    .lean();
  const profile = user?.fitnessProfile;
  const knownAge = profile && (profile.birthDate || profile.age) ? ageFromProfile(profile) : null;
  return {
    bodyWeightKg: profile?.weightKg ?? null,
    maxHr: effectiveMaxHr({ maxHr: profile?.maxHr ?? null, age: knownAge }).value,
    ftpW: profile?.ftpW ?? null,
  };
}

async function findOwned(userId: string, sessionId: string): Promise<IWorkoutSession> {
  const session = await WorkoutSession.findOne({ _id: sessionId, userId }).lean();
  if (!session) throw notFound("Workout not found");
  return session as IWorkoutSession;
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** The workout currently in progress, if any. */
export async function getActiveSession(userId: string): Promise<SessionSummaryDTO | null> {
  await getDb();
  const session = await WorkoutSession.findOne({ userId, status: "in_progress" }).lean();
  return session ? toSessionSummaryDTO(session as IWorkoutSession) : null;
}

export async function getSession(userId: string, sessionId: string): Promise<SessionDTO> {
  await getDb();
  return toSessionDTO(await findOwned(userId, sessionId));
}

/** The current id of a workout that was converted from the pre-v3 `workouts` collection. */
export async function findSessionIdByLegacyId(userId: string, legacyWorkoutId: string): Promise<string | null> {
  if (!mongoose.isValidObjectId(legacyWorkoutId)) return null;
  await getDb();
  await ensureWorkoutsMigrated(userId);
  const session = await WorkoutSession.findOne({
    userId,
    legacyWorkoutId: new mongoose.Types.ObjectId(legacyWorkoutId),
  })
    .select("_id")
    .lean();
  return session ? String(session._id) : null;
}

/** What the user did the last time, for each exercise. */
export async function getPreviousPerformance(
  userId: string,
  exerciseIds: string[],
  excludeSessionId?: string
): Promise<PreviousPerformanceDTO[]> {
  const unique = Array.from(new Set(exerciseIds)).slice(0, 60);
  if (unique.length === 0) return [];
  await getDb();

  const results = await Promise.all(
    unique.map(async (exerciseId) => {
      const session = await WorkoutSession.findOne({
        userId,
        status: "completed",
        "exercises.exerciseId": exerciseId,
        ...(excludeSessionId ? { _id: { $ne: excludeSessionId } } : {}),
      })
        .select("endedAt startedAt exercises")
        .sort({ endedAt: -1 })
        .lean();
      if (!session) return null;

      const sets = session.exercises
        .filter((exercise) => String(exercise.exerciseId) === exerciseId)
        .flatMap((exercise) => exercise.sets.filter((set) => isSetLogged(set, exercise.trackingType)))
        .map((set) => ({
          type: set.type,
          weightKg: set.weightKg ?? null,
          reps: set.reps ?? null,
          durationSec: set.durationSec ?? null,
          distanceM: set.distanceM ?? null,
          rpe: set.rpe ?? null,
        }));
      if (sets.length === 0) return null;

      const previous: PreviousPerformanceDTO = {
        exerciseId,
        sessionId: String(session._id),
        performedAt: (session.endedAt || session.startedAt).toISOString(),
        sets,
      };
      return previous;
    })
  );
  return results.filter((item): item is PreviousPerformanceDTO => item !== null);
}

export async function listSessions(
  userId: string,
  options: { cursor?: string; limit?: number; exerciseId?: string } = {}
): Promise<{ sessions: SessionSummaryDTO[]; nextCursor: string | null }> {
  await getDb();
  await ensureWorkoutsMigrated(userId);
  const limit = Math.min(50, Math.max(1, options.limit ?? 20));

  const filter: Record<string, unknown> = { userId, status: "completed" };
  if (options.cursor) filter.endedAt = { $lt: new Date(options.cursor) };
  if (options.exerciseId) filter["exercises.exerciseId"] = options.exerciseId;

  const docs = await WorkoutSession.find(filter)
    .select("routineId name status startedAt endedAt durationSec localDate totals effort source exercises.name exercises.muscleGroup exercises.activity")
    .sort({ endedAt: -1 })
    .limit(limit + 1)
    .lean();

  const page = docs.slice(0, limit);
  const last = page[page.length - 1];
  return {
    sessions: page.map((doc) => toSessionSummaryDTO(doc as IWorkoutSession)),
    nextCursor: docs.length > limit && last?.endedAt ? last.endedAt.toISOString() : null,
  };
}

export interface ExerciseHistoryEntry {
  sessionId: string;
  sessionName: string;
  performedAt: string;
  localDate: string;
  unit: "kg" | "lbs";
  bestE1rmKg: number | null;
  volumeKg: number;
  sets: Array<{
    type: string;
    weightKg: number | null;
    reps: number | null;
    durationSec: number | null;
    distanceM: number | null;
    rpe: number | null;
    prKinds: PrKind[];
  }>;
}

/** Every time the user performed an exercise, newest first. */
export async function getExerciseHistory(
  userId: string,
  exerciseId: string,
  limit: number = 30
): Promise<ExerciseHistoryEntry[]> {
  await getDb();
  const sessions = await WorkoutSession.find({
    userId,
    status: "completed",
    "exercises.exerciseId": exerciseId,
  })
    .select("name endedAt startedAt localDate exercises")
    .sort({ endedAt: -1 })
    .limit(Math.min(100, limit))
    .lean();

  return sessions
    .map((session) => {
      const blocks = session.exercises.filter((exercise) => String(exercise.exerciseId) === exerciseId);
      const sets = blocks.flatMap((exercise) =>
        exercise.sets.filter((set) => isSetLogged(set, exercise.trackingType))
      );
      let bestE1rmKg: number | null = null;
      let volumeKg = 0;
      for (const set of sets) {
        if (set.type === "warmup") continue;
        const e1rm = estimateOneRepMaxKg(set.weightKg, set.reps);
        if (e1rm && (!bestE1rmKg || e1rm > bestE1rmKg)) bestE1rmKg = e1rm;
        volumeKg += (set.weightKg ?? 0) * (set.reps ?? 0);
      }
      const entry: ExerciseHistoryEntry = {
        sessionId: String(session._id),
        sessionName: session.name,
        performedAt: (session.endedAt || session.startedAt).toISOString(),
        localDate: session.localDate,
        unit: blocks[0]?.unit === "lbs" ? "lbs" : "kg",
        bestE1rmKg,
        volumeKg: Math.round(volumeKg),
        sets: sets.map((set) => ({
          type: set.type,
          weightKg: set.weightKg ?? null,
          reps: set.reps ?? null,
          durationSec: set.durationSec ?? null,
          distanceM: set.distanceM ?? null,
          rpe: set.rpe ?? null,
          prKinds: set.prKinds || [],
        })),
      };
      return entry;
    })
    .filter((entry) => entry.sets.length > 0);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

/**
 * Starts a new workout: from a routine, as a repeat of a past workout, or
 * empty. A user has at most one workout in progress.
 */
export async function startSession(
  actor: Actor,
  input: { routineId?: string; repeatSessionId?: string; name?: string; startedAt?: string }
): Promise<{ session: SessionDTO; previous: PreviousPerformanceDTO[] }> {
  await getDb();
  await ensureWorkoutsMigrated(actor.userId);

  const active = await WorkoutSession.findOne({ userId: actor.userId, status: "in_progress" })
    .select("_id name")
    .lean();
  if (active) {
    throw conflict("You already have a workout in progress", {
      sessionId: String(active._id),
      sessionName: active.name,
    });
  }

  const now = new Date();
  const startedAt = input.startedAt ? new Date(input.startedAt) : now;
  assertPlausibleStart(startedAt);

  let name = input.name?.trim() || "";
  let routineId: mongoose.Types.ObjectId | null = null;
  let exercises: SessionExerciseData[] = [];

  if (input.routineId) {
    const routine = await Routine.findOne({ _id: input.routineId, userId: actor.userId, archivedAt: null }).lean();
    if (!routine) throw notFound("Routine not found");
    routineId = routine._id;
    name = name || routine.name;
    const snapshots = await loadExerciseSnapshots(
      actor.userId,
      routine.exercises.map((exercise) => String(exercise.exerciseId)),
      { allowArchived: true }
    );
    exercises = buildExercises(
      routine.exercises
        .filter((exercise) => snapshots.has(String(exercise.exerciseId)))
        .map((exercise) => ({
          exerciseId: String(exercise.exerciseId),
          unit: exercise.unit,
          restSec: exercise.restSec ?? null,
          notes: exercise.notes || "",
          supersetGroup: exercise.supersetGroup ?? null,
          sets: exercise.sets.map((set) => ({
            type: set.type,
            weightKg: null,
            reps: null,
            durationSec: null,
            distanceM: null,
            rpe: null,
            done: false,
            doneAt: null,
            targetRepMin: set.repMin ?? null,
            targetRepMax: set.repMax ?? null,
            targetWeightKg: set.targetWeightKg ?? null,
            targetDurationSec: set.targetDurationSec ?? null,
            targetZone: set.targetZone ?? null,
            targetDistanceM: set.targetDistanceM ?? null,
          })),
        })),
      snapshots,
      actor.weightUnit
    );
  } else if (input.repeatSessionId) {
    const source = await findOwned(actor.userId, input.repeatSessionId);
    routineId = source.routineId;
    name = name || source.name;
    const snapshots = await loadExerciseSnapshots(
      actor.userId,
      source.exercises.map((exercise) => String(exercise.exerciseId)),
      { allowArchived: true }
    );
    exercises = buildExercises(
      source.exercises
        .filter((exercise) => snapshots.has(String(exercise.exerciseId)))
        .map((exercise) => ({
          exerciseId: String(exercise.exerciseId),
          unit: exercise.unit,
          restSec: exercise.restSec ?? null,
          notes: exercise.notes || "",
          supersetGroup: exercise.supersetGroup ?? null,
          sets: exercise.sets.map((set) => ({
            type: set.type,
            weightKg: null,
            reps: null,
            durationSec: null,
            distanceM: null,
            rpe: null,
            done: false,
            doneAt: null,
            targetRepMin: set.reps ?? set.targetRepMin ?? null,
            targetRepMax: set.reps ?? set.targetRepMax ?? null,
            targetWeightKg: set.weightKg ?? set.targetWeightKg ?? null,
            targetDurationSec: set.durationSec ?? set.targetDurationSec ?? null,
            targetZone: set.targetZone ?? null,
            targetDistanceM: set.distanceM ?? set.targetDistanceM ?? null,
          })),
        })),
      snapshots,
      actor.weightUnit
    );
  }

  if (!name) name = `${capitalize(localWeekdayKey(startedAt, actor.timezone))} workout`;

  let created;
  try {
    created = await WorkoutSession.create({
      userId: actor.userId,
      routineId,
      name: name.slice(0, 80),
      status: "in_progress",
      startedAt,
      timezone: actor.timezone,
      localDate: localDateString(startedAt, actor.timezone),
      exercises,
      totals: { ...computeTotals(exercises), calories: 0, prCount: 0 },
      version: 0,
      isPastLog: Boolean(input.startedAt),
    });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      throw conflict("You already have a workout in progress");
    }
    throw err;
  }

  const session = toSessionDTO(created.toObject() as IWorkoutSession);
  const previous = await getPreviousPerformance(
    actor.userId,
    session.exercises.map((exercise) => exercise.exerciseId),
    session.id
  );
  return { session, previous };
}

/**
 * Saves the current state of a workout (autosave while it is in progress, or
 * an edit of a finished one). `version` guards against overwriting a newer
 * copy saved from somewhere else.
 */
export async function saveSession(actor: Actor, sessionId: string, input: SessionSaveInput): Promise<SessionDTO> {
  await getDb();
  const current = await findOwned(actor.userId, sessionId);
  if (current.version !== input.version) {
    throw conflict("This workout was updated on another device", {
      version: current.version,
      status: current.status,
    });
  }

  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.notes !== undefined) set.notes = input.notes;
  // Session effort: a number sets it, null clears it, absent leaves it alone.
  let effort = current.effort ?? null;
  if (input.effort !== undefined) {
    effort = input.effort;
    if (input.effort === null) unset.effort = "";
    else set.effort = input.effort;
  }

  let startedAt = current.startedAt;
  if (input.startedAt) {
    startedAt = new Date(input.startedAt);
    assertPlausibleStart(startedAt);
    set.startedAt = startedAt;
    set.localDate = localDateString(startedAt, current.timezone || actor.timezone);
  }

  let exercises: SessionExerciseData[] = current.exercises;
  if (input.exercises) {
    const snapshots = await loadExerciseSnapshots(
      actor.userId,
      input.exercises.map((exercise) => exercise.exerciseId),
      { allowArchived: true }
    );
    exercises = buildExercises(input.exercises, snapshots, actor.weightUnit);
    set.exercises = exercises;
  }

  const completed = current.status === "completed";
  let durationSec = current.durationSec;
  if (completed) {
    if (input.exercises) {
      exercises = loggedOnly(exercises);
      set.exercises = exercises;
    }
    if (input.durationSec !== undefined) durationSec = input.durationSec;
    const loggedSets = computeTotals(exercises).completedSets;
    if (loggedSets === 0) throw badRequest("A finished workout needs at least one logged set");
    // A recorded ride's elapsed time includes its stops, so it may pass the moving time plus an hour:
    // an edit keeps that recorded time.
    const recordedSec = current.trackId ? current.durationSec ?? 0 : 0;
    durationSec = plausibleDurationSec(durationSec, loggedSets, Math.max(maxSessionSecondsFor(exercises), recordedSec));
    set.durationSec = durationSec;
    set.endedAt = new Date(startedAt.getTime() + durationSec * 1000);
    set.totals = totalsFor(exercises, durationSec, await trainingProfileOf(actor.userId), effort);
  } else {
    set.totals = { ...computeTotals(exercises), calories: 0, prCount: 0 };
  }

  const update: Record<string, unknown> = { $set: set, $inc: { version: 1 } };
  if (Object.keys(unset).length > 0) update.$unset = unset;
  const result = await WorkoutSession.updateOne(
    { _id: sessionId, userId: actor.userId, version: input.version },
    update,
    { runValidators: true }
  );
  if (result.matchedCount === 0) {
    throw conflict("This workout was updated on another device");
  }

  if (completed) {
    const exerciseIds = [
      ...current.exercises.map((exercise) => String(exercise.exerciseId)),
      ...exercises.map((exercise) => String(exercise.exerciseId)),
    ];
    await recomputeExerciseRecords(actor.userId, exerciseIds);
    await recomputeDays(actor.userId, [current.localDate, set.localDate as string | undefined]);
    await recomputeRoutineStats(actor.userId, [current.routineId]);
  }

  return getSession(actor.userId, sessionId);
}

export interface FinishedRecord {
  exerciseName: string;
  kinds: PrKind[];
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  unit: "kg" | "lbs";
}

/** Personal records flagged in a finished session, for the summary. */
function recordsOf(session: IWorkoutSession): FinishedRecord[] {
  const records: FinishedRecord[] = [];
  for (const exercise of session.exercises) {
    for (const set of exercise.sets) {
      if (!set.prKinds || set.prKinds.length === 0) continue;
      records.push({
        exerciseName: exercise.name,
        kinds: set.prKinds,
        weightKg: set.weightKg ?? null,
        reps: set.reps ?? null,
        durationSec: set.durationSec ?? null,
        distanceM: set.distanceM ?? null,
        unit: exercise.unit === "lbs" ? "lbs" : "kg",
      });
    }
  }
  return records;
}

/**
 * Finishes a workout. Only what was actually logged is kept; totals,
 * calories, personal records and the day's summary are computed here.
 * Calling it again for an already finished workout returns the same result.
 */
export async function finishSession(
  actor: Actor,
  sessionId: string,
  input: SessionFinishInput
): Promise<{ session: SessionDTO; records: FinishedRecord[] }> {
  await getDb();
  const current = await findOwned(actor.userId, sessionId);

  if (current.status !== "completed") {
    let exercises: SessionExerciseData[] = current.exercises;
    if (input.exercises) {
      const snapshots = await loadExerciseSnapshots(
        actor.userId,
        input.exercises.map((exercise) => exercise.exerciseId),
        { allowArchived: true }
      );
      exercises = buildExercises(input.exercises, snapshots, actor.weightUnit);
    }

    const logged = loggedOnly(exercises);
    if (logged.length === 0) {
      throw badRequest("Log at least one set before finishing, or discard the workout.");
    }

    const startedAt = input.startedAt ? new Date(input.startedAt) : current.startedAt;
    if (input.startedAt) assertPlausibleStart(startedAt);
    const loggedSets = logged.reduce((sum, exercise) => sum + exercise.sets.length, 0);

    const maxSeconds = maxSessionSecondsFor(logged);
    let durationSec: number;
    if (input.durationSec !== undefined && input.durationSec > 0) {
      durationSec = Math.min(input.durationSec, maxSeconds);
    } else {
      const endedAt = input.endedAt ? new Date(input.endedAt) : new Date();
      const elapsed = Math.round((endedAt.getTime() - startedAt.getTime()) / 1000);
      if (elapsed >= 60 && elapsed <= maxSeconds) {
        durationSec = elapsed;
      } else {
        // The workout was left open (or the clock is off): use the time of the
        // last logged set, falling back to an estimate from the set count.
        const lastDone = Math.max(
          0,
          ...logged.flatMap((exercise) => exercise.sets.map((set) => set.doneAt?.getTime() || 0))
        );
        const untilLastSet = Math.round((lastDone - startedAt.getTime()) / 1000) + 60;
        durationSec =
          untilLastSet >= 60 && untilLastSet <= maxSeconds
            ? untilLastSet
            : plausibleDurationSec(null, loggedSets);
      }
    }

    const timezone = actor.timezone;
    const localDate = localDateString(startedAt, timezone);
    const effort = input.effort !== undefined ? input.effort : current.effort ?? null;
    const totals = totalsFor(logged, durationSec, await trainingProfileOf(actor.userId), effort);

    const result = await WorkoutSession.updateOne(
      { _id: sessionId, userId: actor.userId, status: "in_progress" },
      {
        $set: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(effort != null ? { effort } : {}),
          exercises: logged,
          status: "completed",
          startedAt,
          endedAt: new Date(startedAt.getTime() + durationSec * 1000),
          durationSec,
          timezone,
          localDate,
          totals,
        },
        // An effort cleared at the finish sheet does not stay behind from an autosave.
        ...(effort == null && current.effort != null ? { $unset: { effort: "" } } : {}),
        $inc: { version: 1 },
      },
      { runValidators: true }
    );

    if (result.matchedCount > 0) {
      await recomputeExerciseRecords(
        actor.userId,
        logged.map((exercise) => String(exercise.exerciseId))
      );
      await recomputeDays(actor.userId, [localDate, current.localDate]);
      // From the workout's own time: a back-dated log is not "done today".
      await recomputeRoutineStats(actor.userId, [current.routineId]);
    }
  }

  const finished = await findOwned(actor.userId, sessionId);
  return { session: toSessionDTO(finished), records: recordsOf(finished) };
}

export interface CardioLogOptions {
  /** Where it came from: the form ("form"), a confirmed Coach card ("coach"), a file or a GPS recording. */
  source: SessionSource;
  /** A fixed id, so a retried request (the Coach's commit) finds the session instead of adding a second. */
  sessionId?: mongoose.Types.ObjectId;
  /**
   * A recording's moving time: the set's time, while the session keeps the elapsed time, so a stop
   * changes neither calories nor load. Ignored under a minute (the set then keeps the elapsed time).
   */
  movingSec?: number;
}

/**
 * A retried log whose session already exists: rebuild what the first try may
 * not have reached (the records, the day's numbers), as a retried Coach meal
 * does, and return the session as it is.
 */
async function settleExistingLog(
  userId: string,
  session: IWorkoutSession
): Promise<{ session: SessionDTO; records: FinishedRecord[] }> {
  // A request for the same log may be writing the same records or day at this moment: a duplicate
  // key from either step means that one is, and it leaves them right. Each step runs either way.
  const tolerateDuplicate = (err: unknown) => {
    if ((err as { code?: number })?.code !== 11000) throw err;
  };
  await recomputeExerciseRecords(
    userId,
    session.exercises.map((exercise) => String(exercise.exerciseId))
  ).catch(tolerateDuplicate);
  await recomputeDays(userId, [session.localDate]).catch(tolerateDuplicate);
  const saved = await findOwned(userId, String(session._id));
  return { session: toSessionDTO(saved), records: recordsOf(saved) };
}

/**
 * Logs a cardio session that already happened, finished in one step: the
 * same work as finishing a workout (records, the day's numbers), with one
 * exercise (the activity's catalog entry) and one set holding the totals.
 * It has no routine, so no routine statistics change.
 */
export async function logCardioSession(
  actor: Actor,
  input: CardioLogInput,
  options: CardioLogOptions
): Promise<{ session: SessionDTO; records: FinishedRecord[] }> {
  await getDb();
  await ensureWorkoutsMigrated(actor.userId);

  if (options.sessionId) {
    const existing = await WorkoutSession.findOne({ _id: options.sessionId, userId: actor.userId }).lean();
    if (existing) return settleExistingLog(actor.userId, existing as IWorkoutSession);
  }

  const entry = (await availableCardioActivities()).get(input.activity);
  if (!entry) throw badRequest("That activity is not available");
  const snapshot = (await loadExerciseSnapshots(actor.userId, [entry.exerciseId])).get(entry.exerciseId);
  if (!snapshot) throw badRequest("That activity is not available");

  const now = Date.now();
  const endedAt = input.endedAt ? new Date(input.endedAt) : new Date(now);
  if (Number.isNaN(endedAt.getTime())) throw badRequest("That time is not valid");
  if (endedAt.getTime() > now + 5 * 60_000) throw badRequest("A workout cannot end in the future");
  const durationSec = Math.min(Math.round(input.durationSec), MAX_CONTINUOUS_SECONDS);
  const startedAt = new Date(endedAt.getTime() - durationSec * 1000);
  assertPlausibleStart(startedAt);
  const movingSec = options.movingSec !== undefined ? Math.round(options.movingSec) : null;
  const setSec = movingSec !== null && movingSec >= 60 ? Math.min(movingSec, durationSec) : durationSec;

  const effort = input.effort ?? null;
  const exercise: SessionExerciseData = {
    exerciseId: new mongoose.Types.ObjectId(snapshot.exerciseId),
    name: snapshot.name,
    primaryMuscle: snapshot.primaryMuscle,
    muscleGroup: snapshot.muscleGroup,
    trackingType: "cardio",
    unit: actor.weightUnit,
    restSec: null,
    notes: "",
    supersetGroup: null,
    metValue: snapshot.metValue,
    activity: input.activity,
    sets: [
      {
        type: "working",
        weightKg: null,
        reps: null,
        durationSec: setSec,
        distanceM: input.distanceM ? Math.round(input.distanceM) : null,
        rpe: null,
        done: true,
        doneAt: endedAt,
        targetRepMin: null,
        targetRepMax: null,
        targetWeightKg: null,
        targetDurationSec: null,
        prKinds: [] as PrKind[],
        ...cardioValuesOf({
          avgHr: input.avgHr,
          maxHr: input.maxHr,
          avgPowerW: input.avgPowerW,
          elevationGainM: input.elevationGainM,
        }),
      },
    ],
  };
  const exercises = [exercise];
  const localDate = localDateString(startedAt, actor.timezone);
  const totals = totalsFor(exercises, durationSec, await trainingProfileOf(actor.userId), effort);

  let createdId: string;
  try {
    const doc = await WorkoutSession.create({
      ...(options.sessionId ? { _id: options.sessionId } : {}),
      userId: actor.userId,
      routineId: null,
      name: (activityOf(input.activity)?.label ?? snapshot.name).slice(0, 80),
      notes: input.notes?.trim() || "",
      status: "completed",
      startedAt,
      endedAt,
      durationSec,
      timezone: actor.timezone,
      localDate,
      exercises,
      totals,
      version: 0,
      isPastLog: true,
      ...(effort != null ? { effort } : {}),
      source: options.source,
    });
    createdId = String(doc._id);
  } catch (err) {
    // The same fixed id twice at once (a retried commit): the first one stands.
    if ((err as { code?: number })?.code === 11000 && options.sessionId) {
      return settleExistingLog(actor.userId, await findOwned(actor.userId, String(options.sessionId)));
    }
    throw err;
  }

  await recomputeExerciseRecords(actor.userId, [snapshot.exerciseId]);
  await recomputeDays(actor.userId, [localDate]);

  const saved = await findOwned(actor.userId, createdId);
  return { session: toSessionDTO(saved), records: recordsOf(saved) };
}

/** Throws away a workout in progress. Finished workouts are never touched. */
export async function discardSession(userId: string, sessionId: string): Promise<void> {
  await getDb();
  const result = await WorkoutSession.deleteOne({ _id: sessionId, userId, status: "in_progress" });
  if (result.deletedCount === 0) throw notFound("No workout in progress to discard");
}

/** Deletes a finished workout and rebuilds everything derived from it. */
export async function deleteSession(userId: string, sessionId: string): Promise<void> {
  await getDb();
  // Its track goes first: a failure in between leaves a workout without its route, never a route
  // without its workout (the workout page shows a workout whose track is gone without it).
  await deleteTrackForSession(userId, sessionId);
  const session = await WorkoutSession.findOneAndDelete({ _id: sessionId, userId }).lean();
  if (!session) throw notFound("Workout not found");
  if (session.status === "completed") {
    await recomputeExerciseRecords(
      userId,
      session.exercises.map((exercise) => String(exercise.exerciseId))
    );
    await recomputeDays(userId, [session.localDate]);
    await recomputeRoutineStats(userId, [session.routineId]);
  }
}

/**
 * Heart rate added to a recorded workout afterwards ("Add heart rate from a
 * file", lib/tracks/import.ts, which first writes it on the track): every
 * logged cardio set gets the average and maximum, then the totals (the load)
 * and the day are worked out again.
 */
export async function setSessionHeartRate(
  actor: Actor,
  sessionId: string,
  heartRate: { avgHr: number; maxHr: number }
): Promise<SessionDTO> {
  await getDb();
  const current = await findOwned(actor.userId, sessionId);
  if (current.status !== "completed") throw badRequest("Finish the workout first");
  const exercises: SessionExerciseData[] = current.exercises.map((exercise) =>
    exercise.trackingType !== "cardio"
      ? exercise
      : {
          ...exercise,
          sets: exercise.sets.map((set) =>
            isSetLogged(set, "cardio") ? { ...set, avgHr: heartRate.avgHr, maxHr: heartRate.maxHr } : set
          ),
        }
  );
  const totals = totalsFor(exercises, current.durationSec, await trainingProfileOf(actor.userId), current.effort ?? null);
  const result = await WorkoutSession.updateOne(
    { _id: current._id, userId: actor.userId, version: current.version },
    { $set: { exercises, totals: { ...totals, prCount: current.totals?.prCount ?? 0 } }, $inc: { version: 1 } },
    { runValidators: true }
  );
  if (result.matchedCount === 0) throw conflict("This workout was updated on another device");
  await recomputeDays(actor.userId, [current.localDate]);
  return toSessionDTO(await findOwned(actor.userId, sessionId));
}

// ---------------------------------------------------------------------------
// Overview for the dashboard
// ---------------------------------------------------------------------------

export interface WeekOverview {
  sessions: SessionSummaryDTO[];
  setsByMuscleGroup: Record<string, number>;
  volumeKg: number;
  /** Seconds and metres of logged cardio sets this week (0 without cardio). */
  cardioSec: number;
  distanceM: number;
}

/** Calendar days ("YYYY-MM-DD") on which the user finished a workout, within a range. */
export async function listTrainingDates(userId: string, from: string, to: string): Promise<string[]> {
  await getDb();
  const dates = await WorkoutSession.distinct("localDate", {
    userId: new mongoose.Types.ObjectId(userId),
    status: "completed",
    localDate: { $gte: from, $lte: to },
  });
  return dates.map(String);
}

/** Finished workouts and training volume for a set of calendar days. */
export async function getWeekOverview(userId: string, dateStrings: string[]): Promise<WeekOverview> {
  await getDb();
  await ensureWorkoutsMigrated(userId);
  const sessions = await WorkoutSession.find({
    userId,
    status: "completed",
    localDate: { $in: dateStrings },
  })
    .select("routineId name status startedAt endedAt durationSec localDate totals exercises effort source")
    .sort({ endedAt: 1 })
    .lean();

  const setsByMuscleGroup: Record<string, number> = {};
  let volumeKg = 0;
  let cardioSec = 0;
  let distanceM = 0;
  for (const session of sessions) {
    volumeKg += session.totals?.volumeKg || 0;
    for (const exercise of session.exercises) {
      const logged = exercise.sets.filter(
        (set) => set.type !== "warmup" && isSetLogged(set, exercise.trackingType)
      ).length;
      setsByMuscleGroup[exercise.muscleGroup] = (setsByMuscleGroup[exercise.muscleGroup] || 0) + logged;
      // Read from the sets, so sessions stored before the cardio totals existed count too.
      if (exercise.trackingType !== "cardio") continue;
      for (const set of exercise.sets) {
        if (!isSetLogged(set, exercise.trackingType)) continue;
        cardioSec += set.durationSec ?? 0;
        distanceM += set.distanceM ?? 0;
      }
    }
  }
  return {
    sessions: sessions.map((session) => toSessionSummaryDTO(session as IWorkoutSession)),
    setsByMuscleGroup,
    volumeKg: Math.round(volumeKg),
    cardioSec: Math.round(cardioSec),
    distanceM: Math.round(distanceM),
  };
}
