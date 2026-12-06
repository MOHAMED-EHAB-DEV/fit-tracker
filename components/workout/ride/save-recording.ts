import { api } from "@/lib/client/api";
import type { NativeRideActivity, NativeRideTrack } from "@/services/webview-bridge";
import { TrackFileError, type ReducedTrack } from "@/lib/tracks/types";
import type { SessionDTO } from "@/lib/workouts/types";

/**
 * Turns a finished phone recording into what is saved, and saves it: the
 * points are reduced on this device with the watch-file code (Phase 5), and
 * only the result (totals, a short route, short series) is sent, with the
 * recording's own id as the request id, so sending it twice makes one workout.
 */

export type ReducedRecording = { track: ReducedTrack; problem?: undefined } | { track?: undefined; problem: string };

export async function reduceRecording(recording: NativeRideTrack): Promise<ReducedRecording> {
  const [{ GPS_TOO_FEW_POSITIONS, gpsRecordingProblem, samplesFromGps }, { reduceTrack }] = await Promise.all([
    import("@/lib/tracks/gps"),
    import("@/lib/tracks/reduce"),
  ]);
  const problem = gpsRecordingProblem(recording.points);
  if (problem) return { problem };
  try {
    return { track: reduceTrack(samplesFromGps(recording.points, recording.elevation)) };
  } catch (err) {
    // The times and the length passed above, so only the cleaning (spikes dropped) can leave too little.
    if (err instanceof TrackFileError) return { problem: GPS_TOO_FEW_POSITIONS };
    throw err;
  }
}

export interface RecordingToSave {
  id: string;
  activity: NativeRideActivity;
  effort: number | null;
  track: ReducedTrack;
}

export async function saveRecording(recording: RecordingToSave): Promise<SessionDTO> {
  const data = await api<{ session: SessionDTO }>("/api/sessions/import", {
    method: "POST",
    body: {
      source: "gps",
      requestId: recording.id,
      activity: recording.activity,
      effort: recording.effort,
      track: recording.track,
    },
  });
  return data.session;
}

// A recording the rider chose to save while offline waits on the phone; this
// marks it, with the choices made, so it is sent when the app next opens online.
const PENDING_KEY = "ft:ride-pending";

export interface PendingRecording {
  id: string;
  activity: NativeRideActivity;
  effort: number | null;
  owner: string;
}

export function readPendingRecording(): PendingRecording | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(PENDING_KEY) || "null") as Partial<PendingRecording> | null;
    if (!value || typeof value.id !== "string" || typeof value.owner !== "string" || typeof value.activity !== "string") return null;
    const effort = typeof value.effort === "number" ? value.effort : null;
    return { id: value.id, activity: value.activity as NativeRideActivity, effort, owner: value.owner };
  } catch {
    return null;
  }
}

export function markPendingRecording(recording: PendingRecording): void {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(recording));
  } catch {
    // Storage full or blocked: the recording still waits on the phone, to be saved from the Record screen.
  }
}

export function clearPendingRecording(): void {
  try {
    window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // Nothing to do.
  }
}
