import { z } from "zod";
import { objectId, weekdayKey } from "@/lib/validation/common";
import { BIKE_ACCESS } from "@/lib/training/blocks";
import { LONGEST_SESSION_CHOICES, ROUTINE_SOURCES, WEEK_PRIORITIES } from "@/lib/training/week-builder";
import { MAX_SESSIONS_PER_DAY } from "@/lib/workouts/week-plan";

/** The Coach's week form ("Build my week"). */
export const weekFormSchema = z.object({
  priority: z.enum(WEEK_PRIORITIES),
  freeDays: z
    .array(weekdayKey)
    .min(1, "Choose at least one free day")
    .max(7)
    .transform((days) => Array.from(new Set(days))),
  sessionsPerDay: z.union([z.literal(1), z.literal(2)]),
  longestMinutes: z
    .number()
    .int()
    .refine((minutes) => (LONGEST_SESSION_CHOICES as readonly number[]).includes(minutes), "Choose one of the lengths offered"),
  bike: z.enum(BIKE_ACCESS),
  source: z.enum(ROUTINE_SOURCES),
});
export type WeekFormInput = z.infer<typeof weekFormSchema>;

/** A block id ("tempo-3x10:ride_indoor", "riders-legs"); the server reads it back against the block list. */
const blockId = z
  .string()
  .max(60)
  .regex(/^[a-z0-9-]+(:[a-z_]+)?$/, "That session is not available");

const weekEntry = z.discriminatedUnion("type", [
  z.object({ type: z.literal("routine"), id: objectId }),
  z.object({ type: z.literal("block"), id: blockId }),
]);

/** "Apply week": the proposal as the user left it, by day. A day not given, or given empty, becomes a rest day. */
export const weekApplySchema = z.object({
  days: z
    .array(
      z.object({
        dayOfWeek: weekdayKey,
        entries: z.array(weekEntry).max(MAX_SESSIONS_PER_DAY, `At most ${MAX_SESSIONS_PER_DAY} sessions a day`),
      })
    )
    .max(7)
    .refine((days) => new Set(days.map((day) => day.dayOfWeek)).size === days.length, "Each weekday at most once")
    .refine((days) => days.some((day) => day.entries.length > 0), "Add at least one session"),
});
export type WeekApplyInput = z.infer<typeof weekApplySchema>;
