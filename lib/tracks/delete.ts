import "server-only";
import type { ClientSession, Types } from "mongoose";
import ActivityTrack from "@/lib/db/models/ActivityTrack";

/**
 * Deleting tracks: with their workout and with the account. Kept apart from
 * lib/tracks/store.ts so the account delete (lib/admin/delete-user.ts) can
 * remove tracks without importing anything that reads them.
 */

/** Deletes one session's track. Called before the session itself, so a route never outlives its workout. */
export async function deleteTrackForSession(userId: string, sessionId: string): Promise<void> {
  await ActivityTrack.deleteOne({ sessionId, userId });
}

/** Deletes every track of an account (inside the account delete's transaction when there is one). */
export function deleteTracksForUser(userId: Types.ObjectId, session: ClientSession | null) {
  return ActivityTrack.deleteMany({ userId }, session ? { session } : {});
}
