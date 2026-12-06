import "server-only";
import mongoose from "mongoose";
import ActivityTrack, { type IActivityTrack } from "@/lib/db/models/ActivityTrack";
import WorkoutSession from "@/lib/db/models/WorkoutSession";
import { badRequest, notFound } from "@/lib/api/errors";
import { packRoute, packSeries, unpackRoute, unpackSeries } from "@/lib/tracks/pack";
import {
  ROUTE_SCALE,
  SERIES_KEYS,
  type ReducedTrack,
  type SeriesKey,
  type SeriesValues,
  type TrackDTO,
  type TrackFormat,
  type TrackSource,
  type TrackTotals,
} from "@/lib/tracks/types";
import { zoneForHeartRate } from "@/lib/training/zones";
import { trainingProfileOf } from "@/lib/workouts/sessions";
import type { TrackHeartRateInput } from "@/lib/validation/tracks";

/**
 * Stores and reads a session's track (lib/db/models/ActivityTrack.ts). Only
 * the import and GPS routes write here, and only the owner's workout page and
 * the owner's export read here. Never imported by the admin panel or the AI
 * Coach (tests/tracks.privacy.test.ts checks it).
 */

/** Seconds in each heart-rate zone; each step with a value counts as a whole step. */
export function zoneSecondsOf(hr: SeriesValues | null | undefined, stepSec: number, maxHr: number | null): number[] | null {
  if (!hr || !maxHr) return null;
  const seconds = [0, 0, 0, 0, 0];
  let any = false;
  for (const value of hr) {
    const zone = zoneForHeartRate(value, maxHr);
    if (zone === null) continue;
    seconds[zone - 1] += stepSec;
    any = true;
  }
  return any ? seconds : null;
}

/** [south, west, north, east] of a route, in its own units. */
function boundsOf(route: ReadonlyArray<readonly [number, number]>): number[] | null {
  if (route.length === 0) return null;
  let south = Infinity;
  let west = Infinity;
  let north = -Infinity;
  let east = -Infinity;
  for (const [lat, lon] of route) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
  }
  return [south, west, north, east];
}

/** Stored bytes in whatever form the driver returns them (a Buffer, or BSON Binary from a lean read). */
export function bytesOf(value: unknown): Uint8Array | null {
  if (value == null) return null;
  if (value instanceof Uint8Array) return value;
  const binary = value as { buffer?: unknown; position?: unknown };
  if (binary.buffer instanceof Uint8Array && typeof binary.position === "number") return binary.buffer.subarray(0, binary.position);
  throw new Error("Unexpected packed track data");
}

const toBuffer = (bytes: Uint8Array) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export interface TrackOwner {
  userId: string;
  sessionId: mongoose.Types.ObjectId;
}

/** The document a reduced recording becomes: totals as they are, route and series packed. */
export function trackDocument(owner: TrackOwner, source: TrackSource, format: TrackFormat | null, track: ReducedTrack, maxHr: number | null) {
  const series: Record<string, unknown> = { stepSec: track.grid.stepSec, count: track.grid.count };
  for (const key of SERIES_KEYS) {
    const values = track.series[key];
    if (values) series[key] = toBuffer(packSeries(values));
  }
  const zoneSec = zoneSecondsOf(track.series.hr, track.grid.stepSec, maxHr);
  const bounds = boundsOf(track.route);
  return {
    userId: new mongoose.Types.ObjectId(owner.userId),
    sessionId: owner.sessionId,
    source,
    ...(format ? { format } : {}),
    startedAt: new Date(track.grid.startMs),
    totals: track.totals,
    ...(zoneSec ? { zoneSec } : {}),
    ...(bounds ? { bounds } : {}),
    route: { points: track.route.length, data: toBuffer(packRoute(track.route)) },
    series,
  };
}

/**
 * Stores a session's track and links the session to it. A second call for
 * the same session (a retried import) keeps the track that is there.
 */
export async function attachTrack(
  owner: TrackOwner,
  source: TrackSource,
  format: TrackFormat | null,
  track: ReducedTrack,
  maxHr: number | null
): Promise<mongoose.Types.ObjectId> {
  let trackId: mongoose.Types.ObjectId;
  try {
    const created = await ActivityTrack.create(trackDocument(owner, source, format, track, maxHr));
    trackId = created._id;
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err;
    const existing = await ActivityTrack.findOne({ sessionId: owner.sessionId, userId: owner.userId }).select("_id").lean();
    if (!existing) throw err;
    trackId = existing._id;
  }
  await WorkoutSession.updateOne({ _id: owner.sessionId, userId: owner.userId }, { $set: { trackId } });
  return trackId;
}

function totalsOf(totals: IActivityTrack["totals"]): TrackTotals {
  return {
    durationSec: totals.durationSec,
    movingSec: totals.movingSec,
    distanceM: totals.distanceM,
    elevationGainM: totals.elevationGainM ?? null,
    avgHr: totals.avgHr ?? null,
    maxHr: totals.maxHr ?? null,
    avgPowerW: totals.avgPowerW ?? null,
    avgSpeedKmh: totals.avgSpeedKmh ?? null,
    maxSpeedKmh: totals.maxSpeedKmh ?? null,
  };
}

function routeInDegrees(track: Pick<IActivityTrack, "route">): Array<[number, number]> {
  const bytes = bytesOf(track.route?.data);
  if (!bytes || !track.route.points) return [];
  return unpackRoute(bytes, track.route.points).map(([lat, lon]) => [lat / ROUTE_SCALE, lon / ROUTE_SCALE]);
}

/** The time stored at import, used only when no maximum heart rate is known now. */
const storedZones = (zoneSec: number[] | null | undefined) => (zoneSec && zoneSec.length === 5 ? [...zoneSec] : null);

/**
 * Time in each zone from the stored heart-rate series and the user's maximum
 * heart rate now (their own, else the estimate from their age), so the zones
 * follow a maximum set or changed after the import.
 */
function currentZones(hr: SeriesValues | null, stepSec: number, maxHr: number | null, stored: number[] | null | undefined) {
  return zoneSecondsOf(hr, stepSec, maxHr) ?? storedZones(stored);
}

function toTrackDTO(track: IActivityTrack, maxHr: number | null): TrackDTO {
  const count = track.series.count;
  const series = (key: SeriesKey) => {
    const bytes = bytesOf(track.series[key]);
    return bytes ? unpackSeries(bytes, count) : null;
  };
  const speed = series("speed");
  const hr = series("hr");
  return {
    source: track.source,
    format: track.format ?? null,
    totals: totalsOf(track.totals),
    zoneSec: currentZones(hr, track.series.stepSec, maxHr, track.zoneSec),
    route: routeInDegrees(track),
    grid: { startMs: new Date(track.startedAt).getTime(), stepSec: track.series.stepSec, count },
    series: {
      altM: series("altM"),
      hr,
      speedKmh: speed ? speed.map((value) => (value === null ? null : value / 10)) : null,
      powerW: series("powerW"),
    },
  };
}

/**
 * A session's track for its owner's workout page, or null: no track, a
 * session id that points at nothing, or stored data that cannot be read (the
 * page then shows the workout without its route).
 */
export async function getTrackForSession(userId: string, sessionId: string): Promise<TrackDTO | null> {
  if (!mongoose.isValidObjectId(sessionId)) return null;
  const track = await ActivityTrack.findOne({ sessionId, userId }).lean();
  if (!track) return null;
  const { maxHr } = await trainingProfileOf(userId);
  try {
    return toTrackDTO(track as IActivityTrack, maxHr);
  } catch (err) {
    console.error("[tracks] unreadable track", String(track._id), err instanceof Error ? err.message : err);
    return null;
  }
}

/** The owner's tracks for the data export: totals, time in zones and the route in degrees (no series). */
export async function tracksForExport(userId: string, limit: number) {
  const [tracks, { maxHr }] = await Promise.all([
    ActivityTrack.find({ userId })
      .select("sessionId source format startedAt totals zoneSec route series.count series.stepSec series.hr")
      .sort({ startedAt: -1 })
      .limit(limit)
      .lean(),
    trainingProfileOf(userId),
  ]);
  return tracks.map((track) => {
    let route: Array<[number, number]> = [];
    try {
      route = routeInDegrees(track as IActivityTrack);
    } catch {
      route = [];
    }
    let zoneSec = storedZones(track.zoneSec);
    try {
      const hrBytes = bytesOf(track.series?.hr);
      zoneSec = currentZones(hrBytes ? unpackSeries(hrBytes, track.series.count) : null, track.series.stepSec, maxHr, track.zoneSec);
    } catch {
      // Unreadable heart rate: the time stored at import stays.
    }
    return {
      sessionId: String(track.sessionId),
      source: track.source,
      format: track.format ?? null,
      startedAt: new Date(track.startedAt).toISOString(),
      totals: totalsOf(track.totals),
      zoneSec,
      route,
    };
  });
}

/**
 * Writes heart rate from a file on a stored track: the series, the time in
 * each zone, and the average and maximum. The route, its bounds, the distance
 * and the other series are not touched. The session's own figures are
 * updated by the caller (lib/workouts/sessions.ts).
 */
export async function replaceTrackHeartRate(
  userId: string,
  sessionId: string,
  input: TrackHeartRateInput,
  maxHr: number | null
): Promise<void> {
  if (!mongoose.isValidObjectId(sessionId)) throw notFound("Workout not found");
  const track = await ActivityTrack.findOne({ sessionId, userId }).select("_id series.count series.stepSec").lean();
  if (!track) throw notFound("This workout has no recorded track");
  if (input.hr.length !== track.series.count) throw badRequest("The heart rate does not match this workout's recording");
  const covered = input.hr.filter((value) => value !== null).length;
  if (covered * 2 < track.series.count) throw badRequest("The file covers less than half of this workout.");
  const zoneSec = zoneSecondsOf(input.hr, track.series.stepSec, maxHr);
  await ActivityTrack.updateOne(
    { _id: track._id, userId },
    {
      $set: {
        "series.hr": toBuffer(packSeries(input.hr)),
        "totals.avgHr": input.avgHr,
        "totals.maxHr": input.maxHr,
        ...(zoneSec ? { zoneSec } : {}),
      },
      ...(zoneSec ? {} : { $unset: { zoneSec: "" } }),
    }
  );
}
