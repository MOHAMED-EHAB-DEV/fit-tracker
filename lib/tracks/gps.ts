import { EARLIEST_TRACK_MS, FUTURE_SLACK_MS, MAX_TRACK_SECONDS, MIN_TRACK_SECONDS } from "@/lib/tracks/reduce";
import type { TrackSample } from "@/lib/tracks/types";

/**
 * A recording made by the Android app (docs/design/CYCLING.md, Phase 6), as
 * the page reads it from the phone: positions the phone already judged
 * (accuracy, jumps, auto-pause) and smoothed altitudes. The page reduces it
 * with the same code as a watch file (lib/tracks/reduce.ts) and saves only the
 * result. Pure: shared by the page and the tests.
 */
export interface GpsPoint {
  /** Milliseconds since 1970. */
  t: number;
  /** Degrees. */
  lat: number;
  lon: number;
  /** Smoothed altitude in metres; null where the phone had none it could use. */
  altM: number | null;
  /** Resumed after a pause, or after a GPS jump: nothing is counted from the point before. */
  newSegment: boolean;
}

/**
 * The samples the reducer reads. Altitudes only when the phone trusts the
 * recording's elevation, so a phone with poor altitude saves no climb and no
 * elevation chart instead of a wrong one.
 */
export function samplesFromGps(points: readonly GpsPoint[], elevationTrusted: boolean): TrackSample[] {
  return points.map((point) => {
    const sample: TrackSample = { t: point.t, lat: point.lat, lon: point.lon };
    if (elevationTrusted && point.altM !== null) sample.altM = point.altM;
    if (point.newSegment) sample.newSegment = true;
    return sample;
  });
}

/** What the reducer can still refuse once {@link gpsRecordingProblem} passed: the cleaning left too little. */
export const GPS_TOO_FEW_POSITIONS = "This recording has too few usable GPS positions to save.";

/**
 * Why a recording cannot be saved, in the rider's terms, or null when it can be: the reducer's own limits
 * (lib/tracks/reduce.ts), checked first so the rider reads why instead of a watch file's message.
 */
export function gpsRecordingProblem(points: readonly GpsPoint[], now: number = Date.now()): string | null {
  if (points.length < 2) return "Nothing was recorded: the phone found no GPS position.";
  const first = points[0].t;
  const last = points[points.length - 1].t;
  // The phone dates every point from one reading of its clock, so a wrong clock moves them all.
  if (first < EARLIEST_TRACK_MS || last > now + FUTURE_SLACK_MS) return "This recording cannot be saved: the phone's clock looks wrong.";
  const seconds = Math.round((last - first) / 1000);
  if (seconds < MIN_TRACK_SECONDS) return "This recording is shorter than a minute, too short to save.";
  if (seconds > MAX_TRACK_SECONDS) return "This recording is longer than 12 hours, too long to save.";
  return null;
}
