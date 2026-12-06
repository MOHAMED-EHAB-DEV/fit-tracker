import "server-only";
import mongoose from "mongoose";
import { getDb } from "@/lib/db/mongoose";
import { notFound } from "@/lib/api/errors";
import User, { type IGuideStepRecord, type IUser } from "@/lib/db/models/User";
import Meal from "@/lib/db/models/Meal";
import DailyLog from "@/lib/db/models/DailyLog";
import BodyComp from "@/lib/db/models/BodyComp";
import Routine from "@/lib/db/models/Routine";
import WorkoutSession from "@/lib/db/models/WorkoutSession";
import Habit from "@/lib/db/models/Habit";
import PlannedEvent from "@/lib/db/models/PlannedEvent";
import {
  GUIDE_DATA_STEP_IDS,
  GUIDE_EXISTING_ACCOUNT_DAYS,
  GUIDE_STEPS,
  GUIDE_VISIT_STEP_IDS,
  getGuideStep,
  isGuideStepId,
  type GuideDataStepId,
  type GuideState,
  type GuideStepId,
  type GuideStepState,
  type GuideVia,
} from "@/lib/guide/steps";
import type { GuidePatch } from "@/lib/validation/guide";
import { storedRoutineIds } from "@/lib/workouts/week-plan";

/**
 * Evaluates the getting-started guide for one user, lazily: the account's
 * `guide` field is created the first time it asks, data steps are read from
 * the account's real data, and nothing is ever removed except a skip.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Names the pre-2.1.0 default schedule gave every new account (not planned by the user). */
const LEGACY_SEEDED_REST_NAMES = new Set(["rest & active recovery", "rest / active recovery"]);

const USER_FIELDS =
  "createdAt isProfileComplete fitnessProfile.weightKg fitnessProfile.heightCm fitnessProfile.sex fitnessProfile.maxHr weeklyRoutine guide";

type GuideUser = Pick<IUser, "isProfileComplete" | "fitnessProfile" | "weeklyRoutine" | "guide" | "createdAt"> & {
  _id: mongoose.Types.ObjectId;
};

interface DetectorContext {
  userId: mongoose.Types.ObjectId;
  user: GuideUser;
}

type Detector = (ctx: DetectorContext) => Promise<boolean>;

const exists = async (query: Promise<unknown>): Promise<boolean> => Boolean(await query);

/** Mirrors the session's rule (lib/auth/session.ts): the flag, or the biometrics onboarding saves. */
function profileComplete(user: GuideUser): boolean {
  const profile = user.fitnessProfile;
  return user.isProfileComplete === true || Boolean(profile?.weightKg && profile?.heightCm && profile?.sex);
}

/** Every data step's check: one cheap existence query on an index that starts with userId. */
export const GUIDE_DETECTORS: Record<GuideDataStepId, Detector> = {
  targets: async ({ user }) => profileComplete(user),
  meal: ({ userId }) => exists(Meal.exists({ userId })),
  water: ({ userId }) => exists(DailyLog.exists({ userId, waterMl: { $gt: 0 } })),
  steps: ({ userId }) => exists(DailyLog.exists({ userId, steps: { $gt: 0 } })),
  weight: ({ userId }) => exists(BodyComp.exists({ userId, weight: { $ne: null } })),
  scan: ({ userId }) => exists(Meal.exists({ userId, aiMacros: { $ne: null } })),
  routine: ({ userId }) => exists(Routine.exists({ userId })),
  "week-plan": async ({ user }) =>
    (user.weeklyRoutine || []).some(
      (day) =>
        // Either shape: `routineIds` (two sessions a day) or the older single `routineId`.
        storedRoutineIds(day).length > 0 ||
        (day.isRestDay === true && !LEGACY_SEEDED_REST_NAMES.has((day.workoutName || "").trim().toLowerCase()))
    ),
  workout: ({ userId }) => exists(WorkoutSession.exists({ userId, status: "completed" })),
  // Only logged sets are kept in a finished session, so a cardio exercise in one was done.
  cardio: ({ userId }) =>
    exists(WorkoutSession.exists({ userId, status: "completed", "exercises.trackingType": "cardio" })),
  zones: async ({ user }) => typeof user.fitnessProfile?.maxHr === "number" && user.fitnessProfile.maxHr > 0,
  habit: ({ userId }) => exists(Habit.exists({ userId })),
  event: ({ userId }) => exists(PlannedEvent.exists({ userId })),
  checkin: ({ userId }) =>
    exists(
      BodyComp.exists({
        userId,
        $or: [
          { bodyFatPercent: { $ne: null } },
          { "measurements.chest": { $ne: null } },
          { "measurements.waist": { $ne: null } },
          { "measurements.hips": { $ne: null } },
          { "measurements.arms": { $ne: null } },
          { "measurements.thighs": { $ne: null } },
          { "photos.0": { $exists: true } },
        ],
      })
    ),
  bodyfat: ({ userId }) => exists(BodyComp.exists({ userId, aiAnalysis: { $ne: null } })),
  // The key is encrypted and never selected: only whether one is stored is read.
  "ai-key": ({ userId }) =>
    exists(User.exists({ _id: userId, "preferences.customGeminiApiKey": { $nin: [null, ""] } })),
};

interface EvaluateOptions {
  /** For tests: the current time. */
  now?: Date;
}

function toObjectId(userId: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(userId);
}

async function loadUser(userId: mongoose.Types.ObjectId): Promise<GuideUser> {
  const user = (await User.findById(userId).select(USER_FIELDS).lean()) as GuideUser | null;
  if (!user) throw notFound("User not found");
  return user;
}

/** Stored records by id, ignoring ids that are no longer defined. The first record of an id wins. */
function recordsById(user: GuideUser): Map<GuideStepId, IGuideStepRecord> {
  const map = new Map<GuideStepId, IGuideStepRecord>();
  for (const record of user.guide?.steps || []) {
    if (isGuideStepId(record?.id) && !map.has(record.id)) map.set(record.id, record);
  }
  return map;
}

function accountCreatedAt(user: GuideUser): Date {
  return user.createdAt ? new Date(user.createdAt) : user._id.getTimestamp();
}

/**
 * Adds a record for each step that has none yet. Each write is conditional on
 * the id being absent, so concurrent requests never store a step twice.
 */
async function recordSteps(
  userId: mongoose.Types.ObjectId,
  entries: Array<{ id: GuideStepId; via: GuideVia }>,
  at: Date
): Promise<void> {
  if (entries.length === 0) return;
  await User.bulkWrite(
    entries.map((entry) => ({
      updateOne: {
        filter: { _id: userId, "guide.steps.id": { $ne: entry.id } },
        update: { $push: { "guide.steps": { id: entry.id, via: entry.via, at } } },
      },
    })),
    { ordered: false }
  );
}

function buildState(user: GuideUser): GuideState {
  const records = recordsById(user);
  const steps: GuideStepState[] = GUIDE_STEPS.map((step) => {
    const record = records.get(step.id);
    if (!record) return { id: step.id, group: step.group, kind: step.kind, status: "open", via: null, at: null };
    return {
      id: step.id,
      group: step.group,
      kind: step.kind,
      status: record.via === "skipped" ? "skipped" : "done",
      via: record.via,
      at: record.at ? new Date(record.at).toISOString() : null,
    };
  });
  const done = steps.filter((step) => step.status !== "open").length;
  const total = steps.length;
  return {
    steps,
    done,
    total,
    next: steps.find((step) => step.status === "open")?.id ?? null,
    hidden: Boolean(user.guide?.hiddenAt),
    complete: done === total,
  };
}

/**
 * The guide state for one user. Runs the detectors of the data steps still
 * open (none when the guide is hidden or complete) and stores what became done.
 */
export async function evaluateGuide(userId: string, options: EvaluateOptions = {}): Promise<GuideState> {
  const now = options.now ?? new Date();
  await getDb();
  const id = toObjectId(userId);
  const user = await loadUser(id);
  const records = recordsById(user);
  const additions: Array<{ id: GuideStepId; via: GuideVia }> = [];

  // First evaluation, claimed atomically: an account old enough gets every
  // visit step credited, since nothing stored says which screens it has seen.
  let claimed = false;
  if (!user.guide?.firstEvaluatedAt) {
    const claim = await User.updateOne(
      { _id: id, "guide.firstEvaluatedAt": null },
      { $set: { "guide.firstEvaluatedAt": now } }
    );
    claimed = claim.modifiedCount === 1;
    const ageMs = now.getTime() - accountCreatedAt(user).getTime();
    if (claimed && ageMs >= GUIDE_EXISTING_ACCOUNT_DAYS * DAY_MS) {
      for (const stepId of GUIDE_VISIT_STEP_IDS) {
        if (!records.has(stepId)) additions.push({ id: stepId, via: "credited" });
      }
    }
  }

  try {
    const hidden = Boolean(user.guide?.hiddenAt);
    const complete = GUIDE_STEPS.every((step) => records.has(step.id) || additions.some((a) => a.id === step.id));
    if (!hidden && !complete) {
      const open = GUIDE_DATA_STEP_IDS.filter((stepId) => !records.has(stepId));
      const results = await Promise.all(open.map((stepId) => GUIDE_DETECTORS[stepId]({ userId: id, user })));
      open.forEach((stepId, index) => {
        if (results[index]) additions.push({ id: stepId, via: "data" });
      });
    }

    if (additions.length === 0) return buildState(user);
    await recordSteps(id, additions, now);
  } catch (err) {
    // Release the claim so the next request credits the visit steps again.
    if (claimed) {
      await User.updateOne(
        { _id: id, "guide.firstEvaluatedAt": now },
        { $set: { "guide.firstEvaluatedAt": null } }
      ).catch(() => undefined);
    }
    throw err;
  }
  return buildState(await loadUser(id));
}

/** Marks a signal step (for example `coach`). Idempotent. */
export async function markGuideSignal(userId: string, stepId: GuideStepId, options: EvaluateOptions = {}): Promise<void> {
  if (getGuideStep(stepId).kind !== "signal") throw new Error(`Guide step "${stepId}" is not a signal step`);
  await getDb();
  await recordSteps(toObjectId(userId), [{ id: stepId, via: "signal" }], options.now ?? new Date());
}

/** Applies one PATCH /api/guide action, then returns the evaluated state. */
export async function applyGuidePatch(
  userId: string,
  patch: GuidePatch,
  options: EvaluateOptions = {}
): Promise<GuideState> {
  const now = options.now ?? new Date();
  await getDb();
  const id = toObjectId(userId);

  if (patch.visit !== undefined) {
    if (getGuideStep(patch.visit).kind !== "visit") throw new Error("Not a visit step");
    await recordSteps(id, [{ id: patch.visit, via: "visit" }], now);
  } else if (patch.skip !== undefined) {
    // A step already done stays done: the conditional push leaves it alone.
    await recordSteps(id, [{ id: patch.skip, via: "skipped" }], now);
  } else if (patch.unskip !== undefined) {
    // Removes only a skip, never a real completion.
    await User.updateOne({ _id: id }, { $pull: { "guide.steps": { id: patch.unskip, via: "skipped" } } });
  } else if (patch.hidden === true) {
    await User.updateOne({ _id: id, "guide.hiddenAt": null }, { $set: { "guide.hiddenAt": now } });
  } else if (patch.hidden === false) {
    await User.updateOne({ _id: id, "guide.hiddenAt": { $ne: null } }, { $set: { "guide.hiddenAt": null } });
  }

  return evaluateGuide(userId, { now });
}
