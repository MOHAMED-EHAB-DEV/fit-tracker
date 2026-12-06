/**
 * A recorded activity as the browser reads it from a watch file (Phase 5 of
 * docs/design/CYCLING.md) or the phone records it (Phase 6): samples in time
 * order. Samples are never stored or uploaded; `reduceTrack` keeps the totals,
 * a short route and four short series. Pure: shared by the browser and the
 * server.
 */
export interface TrackSample {
  /** Milliseconds since 1970. */
  t: number;
  /** Degrees; both or neither. */
  lat?: number;
  lon?: number;
  /** Metres above sea level. */
  altM?: number;
  /** Beats a minute. */
  hr?: number;
  /** Watts. */
  powerW?: number;
  /** Metres from the start as the device counted them (used only when there is no position: an indoor ride). */
  distanceM?: number;
  /**
   * A phone recording was paused, or its GPS jumped, just before this sample (Phase 6): no distance
   * and no moving time from the sample before. Files never set it.
   */
  newSegment?: boolean;
}

export const TRACK_FORMATS = ["fit", "tcx", "gpx"] as const;
export type TrackFormat = (typeof TRACK_FORMATS)[number];

/** What a file says the activity was, when it says. */
export type TrackSport = "ride" | "run" | "walk" | "other";

export interface ParsedTrack {
  format: TrackFormat;
  sport: TrackSport | null;
  /** The file says the activity was indoors (a FIT sub-sport such as indoor cycling). */
  indoor: boolean;
  samples: TrackSample[];
}

/** A file that is not a watch file, or holds nothing usable. Its message is shown as it is. */
export class TrackFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrackFileError";
  }
}

/** The four series a track keeps. */
export const SERIES_KEYS = ["altM", "hr", "speed", "powerW"] as const;
export type SeriesKey = (typeof SERIES_KEYS)[number];

/**
 * A series: one value per step of the track's grid (`null` where nothing was
 * recorded), in whole units: altitude in metres, heart rate in beats a minute,
 * speed in tenths of a km/h, power in watts.
 */
export type SeriesValues = Array<number | null>;

export interface TrackGrid {
  /** The first sample's time, in milliseconds since 1970. */
  startMs: number;
  /** Whole seconds between two values; value `i` covers [start + i × step, start + (i + 1) × step). */
  stepSec: number;
  /** How many values each series holds (at most `MAX_SERIES_VALUES`). */
  count: number;
}

export interface TrackTotals {
  /** From the first sample to the last. */
  durationSec: number;
  movingSec: number;
  distanceM: number;
  elevationGainM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgPowerW: number | null;
  avgSpeedKmh: number | null;
  maxSpeedKmh: number | null;
}

/** What is kept of a recording: what the browser uploads and the server packs. */
export interface ReducedTrack {
  grid: TrackGrid;
  totals: TrackTotals;
  /** At most `MAX_ROUTE_POINTS` points, each [latitude, longitude] × 100,000 (five decimals); empty without positions. */
  route: Array<[number, number]>;
  /** Each series, or null when the file has none of it. */
  series: Record<SeriesKey, SeriesValues | null>;
}

export const MAX_ROUTE_POINTS = 1000;
export const MAX_SERIES_VALUES = 600;
/** Route coordinates are stored as integers of this many units a degree (five decimals, about a metre). */
export const ROUTE_SCALE = 100_000;

export const TRACK_SOURCES = ["file", "gps"] as const;
export type TrackSource = (typeof TRACK_SOURCES)[number];

/** A stored track as its owner's workout page shows it: the route in degrees, speed in km/h. */
export interface TrackDTO {
  source: TrackSource;
  format: TrackFormat | null;
  totals: TrackTotals;
  /** Seconds in heart-rate zones 1 to 5, or null without heart rate or a maximum heart rate. */
  zoneSec: number[] | null;
  /** [latitude, longitude] in degrees; empty without a route. */
  route: Array<[number, number]>;
  grid: TrackGrid;
  series: {
    altM: SeriesValues | null;
    hr: SeriesValues | null;
    speedKmh: SeriesValues | null;
    powerW: SeriesValues | null;
  };
}
