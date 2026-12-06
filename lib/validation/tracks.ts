import { z } from "zod";
import { boundedInt, boundedNumber, objectId } from "@/lib/validation/common";
import { effortValue } from "@/lib/validation/workouts";
import { ACTIVITY_KEYS } from "@/lib/workouts/activities";
import { CARDIO_LIMITS as C } from "@/lib/workouts/cardio-limits";
import {
  MAX_ROUTE_POINTS,
  MAX_SERIES_VALUES,
  ROUTE_SCALE,
  SERIES_KEYS,
  TRACK_FORMATS,
  TRACK_SOURCES,
  type SeriesKey,
} from "@/lib/tracks/types";
import { MAX_SPEED_KMH, MAX_TRACK_SECONDS, MIN_TRACK_SECONDS, gridSizeFor } from "@/lib/tracks/reduce";

/**
 * A reduced recording as the browser sends it (lib/tracks/reduce.ts). The
 * limits here are what hold a stored track under 16 KB: at most 1,000 route
 * points, at most 600 values a series, every value within its range.
 */

/** Each series' range, in its stored unit (speed in tenths of a km/h). */
export const SERIES_RANGES: Record<SeriesKey, { min: number; max: number }> = {
  altM: { min: -500, max: 9000 },
  hr: { min: C.heartRate.min, max: C.heartRate.max },
  speed: { min: 0, max: MAX_SPEED_KMH * 10 },
  powerW: { min: C.powerW.min, max: C.powerW.max },
};

const seriesValues = (key: SeriesKey) =>
  z.array(boundedInt(SERIES_RANGES[key].min, SERIES_RANGES[key].max).nullable()).min(1).max(MAX_SERIES_VALUES).nullable();

const routePoint = z.tuple([boundedInt(-90 * ROUTE_SCALE, 90 * ROUTE_SCALE), boundedInt(-180 * ROUTE_SCALE, 180 * ROUTE_SCALE)]);

const heartRate = boundedInt(C.heartRate.min, C.heartRate.max);
const speedKmh = boundedNumber(0, MAX_SPEED_KMH);

/** Every total a recording has (lib/tracks/types.ts `TrackTotals`). */
const totalsSchema = z.object({
  durationSec: boundedInt(MIN_TRACK_SECONDS, MAX_TRACK_SECONDS),
  movingSec: boundedInt(0, MAX_TRACK_SECONDS),
  distanceM: boundedInt(C.distanceM.min, C.distanceM.max),
  elevationGainM: boundedInt(C.elevationGainM.min, C.elevationGainM.max).nullable(),
  avgHr: heartRate.nullable(),
  maxHr: heartRate.nullable(),
  avgPowerW: boundedInt(C.powerW.min, C.powerW.max).nullable(),
  avgSpeedKmh: speedKmh.nullable(),
  maxSpeedKmh: speedKmh.nullable(),
});

export const reducedTrackSchema = z
  .object({
    grid: z.object({
      /** Milliseconds since 1970; checked against the clock by the server. */
      startMs: z.number().int().min(Date.UTC(2000, 0, 1)).max(Date.UTC(2200, 0, 1)),
      stepSec: boundedInt(1, Math.ceil(MAX_TRACK_SECONDS / MAX_SERIES_VALUES)),
      count: boundedInt(1, MAX_SERIES_VALUES),
    }),
    totals: totalsSchema,
    route: z.array(routePoint).max(MAX_ROUTE_POINTS),
    series: z.object({
      altM: seriesValues("altM"),
      hr: seriesValues("hr"),
      speed: seriesValues("speed"),
      powerW: seriesValues("powerW"),
    }),
  })
  .superRefine((track, ctx) => {
    const size = gridSizeFor(track.totals.durationSec);
    if (track.grid.stepSec !== size.stepSec || track.grid.count !== size.count) {
      ctx.addIssue({ code: "custom", path: ["grid"], message: "The series do not match the recording's length" });
    }
    for (const key of SERIES_KEYS) {
      const values = track.series[key];
      if (values && values.length !== track.grid.count) {
        ctx.addIssue({ code: "custom", path: ["series", key], message: "The series do not match the recording's length" });
      }
    }
    const { totals } = track;
    if (totals.movingSec > totals.durationSec) {
      ctx.addIssue({ code: "custom", path: ["totals", "movingSec"], message: "Moving time cannot be longer than the recording" });
    }
    if (totals.avgHr != null && totals.maxHr != null && totals.maxHr < totals.avgHr) {
      ctx.addIssue({ code: "custom", path: ["totals", "maxHr"], message: "The maximum heart rate cannot be below the average" });
    }
    if (totals.avgSpeedKmh != null && totals.maxSpeedKmh != null && totals.maxSpeedKmh < totals.avgSpeedKmh) {
      ctx.addIssue({ code: "custom", path: ["totals", "maxSpeedKmh"], message: "Top speed cannot be below the average" });
    }
  });

/**
 * "Import a file" (source "file", the default) and saving a recording made by
 * the Android app (source "gps", Phase 6): the reduced recording and the
 * choices the page showed.
 */
export const trackImportSchema = z
  .object({
    /**
     * Made once per chosen file (the recording's own id for a GPS recording), so a retry after a
     * lost answer finds the session instead of adding a second.
     */
    requestId: objectId,
    activity: z.enum(ACTIVITY_KEYS),
    source: z.enum(TRACK_SOURCES).optional(),
    /** The file's format; a GPS recording has none. */
    format: z.enum(TRACK_FORMATS).optional(),
    /** Import even though a workout at the same time is in the history ("Import anyway"). */
    force: z.boolean().optional(),
    /** Asked only when the recording has neither heart rate nor power. */
    effort: effortValue.nullable().optional(),
    track: reducedTrackSchema,
  })
  .superRefine((input, ctx) => {
    const source = input.source ?? "file";
    if (source === "file" && !input.format) {
      ctx.addIssue({ code: "custom", path: ["format"], message: "The file's format is missing" });
    }
    if (source === "gps" && input.format) {
      ctx.addIssue({ code: "custom", path: ["format"], message: "A recording has no file format" });
    }
  });
export type TrackImportInput = z.infer<typeof trackImportSchema>;

/** "Add heart rate from a file": heart rate on the stored track's grid, and the file's average and maximum inside it. */
export const trackHeartRateSchema = z
  .object({
    hr: z.array(heartRate.nullable()).min(1).max(MAX_SERIES_VALUES),
    avgHr: heartRate,
    maxHr: heartRate,
  })
  .refine((input) => input.maxHr >= input.avgHr, {
    message: "The maximum heart rate cannot be below the average",
    path: ["maxHr"],
  });
export type TrackHeartRateInput = z.infer<typeof trackHeartRateSchema>;
