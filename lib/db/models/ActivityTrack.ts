import mongoose, { Schema, type Model, type Types } from "mongoose";
import { TRACK_FORMATS, TRACK_SOURCES, type TrackFormat, type TrackSource } from "@/lib/tracks/types";

/**
 * What is kept of a recorded workout (docs/design/CYCLING.md, Phase 5): the
 * totals, the time in each heart-rate zone, the route's bounds, a packed route
 * of at most 1,000 points and four packed series of at most 600 values
 * (lib/tracks/pack.ts). At most 16 KB a document; about 6 KB for a real ride.
 *
 * Never stored: the original file, second-by-second samples, device details.
 * One track per session; deleted with the session and with the account
 * (lib/tracks/delete.ts). Only its owner's workout page reads it: the admin
 * panel, the AI Coach and every list leave it alone.
 */

export interface ITrackTotals {
  durationSec: number;
  movingSec: number;
  distanceM: number;
  elevationGainM?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  avgPowerW?: number | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
}

export interface ITrackSeries {
  /** Whole seconds between two values. */
  stepSec: number;
  /** Values in each series. */
  count: number;
  /** Packed series (lib/tracks/pack.ts); absent when the recording has none of it. */
  altM?: Buffer | null;
  hr?: Buffer | null;
  speed?: Buffer | null;
  powerW?: Buffer | null;
}

export interface IActivityTrack {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  sessionId: Types.ObjectId;
  source: TrackSource;
  /** The file's format, for an imported file. */
  format?: TrackFormat | null;
  /** The first sample's time: where the series start. */
  startedAt: Date;
  totals: ITrackTotals;
  /** Seconds in heart-rate zones 1 to 5, from the heart-rate series; absent without heart rate or a maximum heart rate. */
  zoneSec?: number[] | null;
  /** [south, west, north, east] × 100,000, like the route; absent without a route. */
  bounds?: number[] | null;
  route: { points: number; data: Buffer };
  series: ITrackSeries;
  createdAt: Date;
  updatedAt: Date;
}

const optionalNumber = { type: Number, default: undefined };

const TrackTotalsSchema = new Schema<ITrackTotals>(
  {
    durationSec: { type: Number, required: true, min: 0 },
    movingSec: { type: Number, required: true, min: 0 },
    distanceM: { type: Number, required: true, min: 0 },
    elevationGainM: optionalNumber,
    avgHr: optionalNumber,
    maxHr: optionalNumber,
    avgPowerW: optionalNumber,
    avgSpeedKmh: optionalNumber,
    maxSpeedKmh: optionalNumber,
  },
  { _id: false }
);

const ActivityTrackSchema = new Schema<IActivityTrack>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    sessionId: { type: Schema.Types.ObjectId, ref: "WorkoutSession", required: true, unique: true },
    source: { type: String, enum: TRACK_SOURCES, required: true },
    format: { type: String, enum: TRACK_FORMATS },
    startedAt: { type: Date, required: true },
    totals: { type: TrackTotalsSchema, required: true },
    zoneSec: { type: [Number], default: undefined },
    bounds: { type: [Number], default: undefined },
    // Empty (no points) for an indoor ride; Mongoose's "required" would refuse an empty buffer.
    route: {
      points: { type: Number, required: true, min: 0 },
      data: { type: Buffer, default: () => Buffer.alloc(0) },
    },
    series: {
      stepSec: { type: Number, required: true, min: 1 },
      count: { type: Number, required: true, min: 1 },
      altM: { type: Buffer },
      hr: { type: Buffer },
      speed: { type: Buffer },
      powerW: { type: Buffer },
    },
  },
  { timestamps: true }
);

const ActivityTrack: Model<IActivityTrack> =
  (mongoose.models.ActivityTrack as Model<IActivityTrack>) ||
  mongoose.model<IActivityTrack>("ActivityTrack", ActivityTrackSchema);

export default ActivityTrack;
