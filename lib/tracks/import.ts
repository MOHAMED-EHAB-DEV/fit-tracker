import "server-only";
import mongoose from "mongoose";
import { getDb } from "@/lib/db/mongoose";
import WorkoutSession from "@/lib/db/models/WorkoutSession";
import { badRequest, conflict } from "@/lib/api/errors";
import { attachTrack, replaceTrackHeartRate } from "@/lib/tracks/store";
import { logCardioSession, setSessionHeartRate, trainingProfileOf, type Actor } from "@/lib/workouts/sessions";
import type { TrackHeartRateInput, TrackImportInput } from "@/lib/validation/tracks";

/**
 * The two uses of a watch file (docs/design/CYCLING.md, Phase 5): "Import a
 * file" makes a cardio session with its track; "Add heart rate from a file"
 * adds the heart rate of a watch to a ride recorded without it. A recording
 * made by the Android app (Phase 6) is saved the same way, with source "gps".
 */

/** A workout this close to the file's is the same one: start within two minutes, duration within 5%. */
const DUPLICATE_START_MS = 2 * 60_000;
const DUPLICATE_DURATION_SHARE = 0.05;

export interface DuplicateWorkout {
  id: string;
  name: string;
  startedAt: string;
  durationSec: number | null;
}

/**
 * A finished cardio workout of this user that starts within two minutes of
 * `startMs` and lasts within 5% of one of `durations` (the recording's elapsed
 * time, or its moving time, which is what a watch shows and a user types).
 */
async function findDuplicate(userId: string, startMs: number, durations: number[]): Promise<DuplicateWorkout | null> {
  const shortest = Math.min(...durations) * 1000 * (1 - DUPLICATE_DURATION_SHARE);
  const longest = Math.max(...durations) * 1000 * (1 + DUPLICATE_DURATION_SHARE);
  // Read by the end time, which the history's index covers; the start is checked below.
  const candidates = await WorkoutSession.find({
    userId,
    status: "completed",
    endedAt: { $gte: new Date(startMs - DUPLICATE_START_MS + shortest), $lte: new Date(startMs + DUPLICATE_START_MS + longest) },
  })
    .select("_id name startedAt durationSec exercises.trackingType")
    .lean();
  const match = candidates.find(
    (candidate) =>
      Math.abs(new Date(candidate.startedAt).getTime() - startMs) <= DUPLICATE_START_MS &&
      candidate.exercises.some((exercise) => exercise.trackingType === "cardio") &&
      candidate.durationSec != null &&
      durations.some((duration) => Math.abs((candidate.durationSec as number) - duration) <= duration * DUPLICATE_DURATION_SHARE)
  );
  return match
    ? { id: String(match._id), name: match.name, startedAt: new Date(match.startedAt).toISOString(), durationSec: match.durationSec ?? null }
    : null;
}

/**
 * "Import a file", or a GPS recording from the app. The request id is the new
 * session's id (a recording's own id), so a retry after a lost answer, or a
 * recording sent again, finds it and only finishes what is missing (the
 * track). Only a workout saved the same way counts as that retry: an id that
 * names another of the user's workouts (a gym session) is refused, so a route
 * never lands on it. A file that duplicates a workout is refused with 409 and
 * the workout it matches, unless `force`; a live recording is not checked.
 */
export async function importTrack(actor: Actor, input: TrackImportInput) {
  await getDb();
  const sessionId = new mongoose.Types.ObjectId(input.requestId);
  const { track } = input;
  const source = input.source ?? "file";
  const startMs = track.grid.startMs;
  const durationSec = track.totals.durationSec;

  const existing = await WorkoutSession.findOne({ _id: sessionId, userId: actor.userId }).select("source").lean();
  if (existing && existing.source !== source) throw badRequest("This request was already used for another workout.");
  const isRetry = Boolean(existing);
  if (!isRetry && !input.force && source === "file") {
    const duplicate = await findDuplicate(actor.userId, startMs, [durationSec, track.totals.movingSec]);
    if (duplicate) throw conflict("This workout is already in your history.", { duplicate });
  }

  // Another user's session with this id is refused inside (not found), before anything is stored.
  const result = await logCardioSession(
    actor,
    {
      activity: input.activity,
      endedAt: new Date(startMs + durationSec * 1000).toISOString(),
      durationSec,
      distanceM: track.totals.distanceM > 0 ? track.totals.distanceM : null,
      effort: input.effort ?? null,
      avgHr: track.totals.avgHr,
      maxHr: track.totals.maxHr,
      avgPowerW: track.totals.avgPowerW,
      elevationGainM: track.totals.elevationGainM,
    },
    { source, sessionId, movingSec: track.totals.movingSec }
  );

  const { maxHr } = await trainingProfileOf(actor.userId);
  const format = source === "file" ? (input.format ?? null) : null;
  const trackId = await attachTrack({ userId: actor.userId, sessionId }, source, format, track, maxHr);
  return { ...result, session: { ...result.session, trackId: String(trackId) } };
}

/** "Add heart rate from a file": the track first (it checks the grid and the coverage), then the session. */
export async function addHeartRateFromFile(actor: Actor, sessionId: string, input: TrackHeartRateInput) {
  await getDb();
  const { maxHr } = await trainingProfileOf(actor.userId);
  await replaceTrackHeartRate(actor.userId, sessionId, input, maxHr);
  return setSessionHeartRate(actor, sessionId, { avgHr: input.avgHr, maxHr: input.maxHr });
}
