import mongoose, { Schema, Document, Model } from "mongoose";
import { GUIDE_STEP_IDS, GUIDE_VIA, type GuideStepId, type GuideVia } from "@/lib/guide/steps";

export interface IGuideStepRecord {
  id: GuideStepId;
  at: Date;
  via: GuideVia;
}

/** The getting-started guide. Absent until the account first asks for it (lib/guide/progress.ts). */
export interface IUserGuide {
  steps: IGuideStepRecord[];
  hiddenAt: Date | null;
  firstEvaluatedAt: Date | null;
}

export interface IWeeklyRoutineDay {
  dayOfWeek: "saturday" | "sunday" | "monday" | "tuesday" | "wednesday" | "thursday" | "friday";
  workoutName: string;
  isRestDay: boolean;
  targetMuscleGroups?: string[];
  /** The routine performed on this day (null = unassigned or rest day). Also the first of `routineIds`. */
  routineId?: mongoose.Types.ObjectId | null;
  /**
   * Up to two routines, in order. Written since two sessions a day; older days
   * have only `routineId` and are read as `[routineId]`, never rewritten.
   */
  routineIds?: mongoose.Types.ObjectId[];
}

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  name: string;
  role: "user" | "admin";
  isBanned: boolean;
  tokenVersion: number;
  isProfileComplete: boolean;
  fitnessProfile: {
    sex: "male" | "female" | null;
    birthDate: Date | null;
    age: number | null;
    weightKg: number | null;
    heightCm: number | null;
    activityLevel: "sedentary" | "light" | "moderate" | "active" | "very_active" | null;
    goal: "cut" | "maintain" | "bulk" | null;
    targetCalories: number | null;
    targetProteinG: number | null;
    targetCarbsG: number | null;
    targetFatG: number | null;
    targetFiberG: number | null;
    calorieAdjustment?: number | null;
    /** Optional: the user's own maximum heart rate (bpm). Absent = estimate from age when needed. */
    maxHr?: number | null;
    /** Optional: functional threshold power (W). Never estimated. */
    ftpW?: number | null;
  };
  preferences: {
    stepGoal: number | null;
    waterGoalMl: number | null;
    weekStartDay: string;
    timezone: string;
    weightUnit: "kg" | "lbs";
    restTimerDefaultSec: number | null;
    /** Encrypted at rest and never selected by default. Read via lib/users/profile. */
    customGeminiApiKey?: string | null;
    /** Client-side flag only (never stored): whether a personal key is saved. */
    hasCustomGeminiKey?: boolean;
  };
  /** One-time data migrations already applied to this account. */
  migrations?: {
    workoutsV3At?: Date | null;
  };
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: Date | null;
  weeklyRoutine: IWeeklyRoutineDay[];
  computed: {
    bmr: number | null;
    tdee: number | null;
    proteinTargetG: number | null;
    carbsTargetG: number | null;
    fatTargetG: number | null;
    fiberTargetG: number | null;
    lastComputedAt: Date | null;
  };
  /** Optional: existing accounts have none and nothing backfills it. */
  guide?: IUserGuide;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const GuideSchema = new Schema<IUserGuide>(
  {
    steps: {
      type: [
        {
          id: { type: String, enum: GUIDE_STEP_IDS, required: true },
          at: { type: Date, required: true },
          via: { type: String, enum: GUIDE_VIA, required: true },
          _id: false,
        },
      ],
      default: () => [],
    },
    hiddenAt: { type: Date, default: null },
    firstEvaluatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    isBanned: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    isProfileComplete: { type: Boolean, default: false },
    fitnessProfile: {
      sex: { type: String, enum: ["male", "female"], default: null },
      birthDate: { type: Date, default: null },
      age: { type: Number, default: null },
      weightKg: { type: Number, default: null },
      heightCm: { type: Number, default: null },
      activityLevel: {
        type: String,
        enum: ["sedentary", "light", "moderate", "active", "very_active"],
        default: null,
      },
      goal: { type: String, enum: ["cut", "maintain", "bulk"], default: null },
      targetCalories: { type: Number, default: null },
      targetProteinG: { type: Number, default: null },
      targetCarbsG: { type: Number, default: null },
      targetFatG: { type: Number, default: null },
      targetFiberG: { type: Number, default: null },
      calorieAdjustment: { type: Number, default: null },
      // No defaults: stored only once the user sets them (Settings > Heart rate and power).
      maxHr: { type: Number, min: 100, max: 240 },
      ftpW: { type: Number, min: 50, max: 600 },
    },
    preferences: {
      stepGoal: { type: Number, default: null },
      waterGoalMl: { type: Number, default: null },
      weekStartDay: { type: String, default: "saturday" },
      timezone: { type: String, default: "Africa/Cairo" },
      weightUnit: { type: String, enum: ["kg", "lbs"], default: "kg" },
      restTimerDefaultSec: { type: Number, default: null },
      customGeminiApiKey: { type: String, default: null, select: false },
    },
    migrations: {
      workoutsV3At: { type: Date, default: null },
    },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null, select: false },
    weeklyRoutine: {
      type: [
        {
          dayOfWeek: {
            type: String,
            enum: ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"],
            required: true,
          },
          workoutName: { type: String, required: true },
          isRestDay: { type: Boolean, default: false },
          targetMuscleGroups: [{ type: String }],
          routineId: { type: Schema.Types.ObjectId, ref: "Routine", default: null },
          // No default: an older day keeps no key at all (read as [routineId]).
          routineIds: { type: [{ type: Schema.Types.ObjectId, ref: "Routine" }], default: undefined },
          _id: false,
        },
      ],
      // New accounts start with nothing planned; the Train tab fills this in.
      default: () => [],
    },
    computed: {
      bmr: { type: Number, default: null },
      tdee: { type: Number, default: null },
      proteinTargetG: { type: Number, default: null },
      carbsTargetG: { type: Number, default: null },
      fatTargetG: { type: Number, default: null },
      fiberTargetG: { type: Number, default: null },
      lastComputedAt: { type: Date, default: null },
    },
    // Lazy: written only by lib/guide/progress.ts, never defaulted onto new or old documents.
    guide: { type: GuideSchema, default: undefined },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", UserSchema);

export default User;
