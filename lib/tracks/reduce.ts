import { normalizeSamples } from "@/lib/tracks/samples";
import {
  MAX_ROUTE_POINTS,
  MAX_SERIES_VALUES,
  ROUTE_SCALE,
  TrackFileError,
  type ParsedTrack,
  type ReducedTrack,
  type SeriesValues,
  type TrackGrid,
  type TrackSample,
  type TrackTotals,
} from "@/lib/tracks/types";
import type { ActivityKey } from "@/lib/workouts/activities";

/**
 * What is kept of a recording (docs/design/CYCLING.md, Phase 5, shared with
 * the phone's recordings in Phase 6): the totals, a route of at most 1,000
 * points and four series of at most 600 evenly spaced values. Pure: it runs in
 * the browser, so a large file never travels, and in the tests.
 *
 * Every total comes from the samples alone, never from a file's own summary,
 * so one ride gives the same totals as FIT, TCX or GPX.
 */

/** The longest gap between two samples that is still one stretch of recording; a longer one is a stop. */
export const MAX_GAP_SEC = 30;
export const MIN_TRACK_SECONDS = 60;
/** As long as a logged cardio session may be (what calories credit at most). */
export const MAX_TRACK_SECONDS = 12 * 60 * 60;
/** Top speed a track may report (and the speed series' ceiling), in km/h. */
export const MAX_SPEED_KMH = 150;

/** Moving: at least this speed over a window of at least `MOVING_WINDOW_SEC`. */
const MIN_MOVING_SPEED_MS = 0.5;
const MOVING_WINDOW_SEC = 10;
/** Top speed is the best average over at least this long, so one jumpy fix does not count. */
const TOP_SPEED_WINDOW_SEC = 5;
/** Positions closer than this to the last one kept are GPS jitter, not distance. */
const RADIAL_FILTER_M = 3;
/** The route keeps what Douglas–Peucker keeps down to this distance, at most 1,000 points. */
const ROUTE_MIN_EPSILON_M = 0.5;
/** Altitude is averaged over this window before climbing is counted, then a rise must pass the threshold. */
const ALTITUDE_WINDOW_SEC = 10;
const CLIMB_THRESHOLD_M = 2;
/** A fix this fast from both its neighbours, while they are close to each other, is a bad fix (180 km/h). */
const SPIKE_SPEED_MS = 50;
/** Clocks before this were never set (a watch that lost its time counts from 1989). */
export const EARLIEST_TRACK_MS = Date.UTC(2000, 0, 1);
export const FUTURE_SLACK_MS = 5 * 60_000;
const EARTH_RADIUS_M = 6_371_008.8;
const METRES_PER_DEGREE = (EARTH_RADIUS_M * Math.PI) / 180;

type Positioned = TrackSample & { lat: number; lon: number };
const hasPosition = (sample: TrackSample): sample is Positioned => sample.lat !== undefined && sample.lon !== undefined;

function metresBetween(a: Positioned, b: Positioned): number {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** The grid a recording of this length gets: whole-second steps, at most 600 of them. */
export function gridSizeFor(durationSec: number): { stepSec: number; count: number } {
  const stepSec = Math.max(1, Math.ceil(durationSec / MAX_SERIES_VALUES));
  return { stepSec, count: Math.max(1, Math.ceil(durationSec / stepSec)) };
}

/** Drops a position that jumps away and straight back (one bad fix), keeping the rest of its sample. */
function withoutSpikes(samples: TrackSample[]): TrackSample[] {
  const positioned: number[] = [];
  samples.forEach((sample, index) => {
    if (hasPosition(sample)) positioned.push(index);
  });
  const drop = new Set<number>();
  for (let k = 1; k < positioned.length - 1; k++) {
    const prev = samples[positioned[k - 1]] as Positioned;
    const here = samples[positioned[k]] as Positioned;
    const next = samples[positioned[k + 1]] as Positioned;
    const speed = (a: Positioned, b: Positioned) => metresBetween(a, b) / Math.max(1, (b.t - a.t) / 1000);
    if (speed(prev, here) > SPIKE_SPEED_MS && speed(here, next) > SPIKE_SPEED_MS && speed(prev, next) <= SPIKE_SPEED_MS) {
      drop.add(positioned[k]);
    }
  }
  if (drop.size === 0) return samples;
  return samples.map((sample, index) => {
    if (!drop.has(index)) return sample;
    const rest = { ...sample };
    delete rest.lat;
    delete rest.lon;
    return rest;
  });
}

/**
 * Metres from the start at each sample: from positions when `fromPositions`
 * (see reduceTrack), else from the device's own count, else none. Nothing is
 * counted from the position before a new segment (a phone recording resumed
 * after a pause).
 */
function cumulativeDistance(samples: TrackSample[], fromPositions: boolean): Float64Array | null {
  const cumulative = new Float64Array(samples.length);
  if (fromPositions) {
    let last: Positioned | null = null;
    let total = 0;
    let segmentPending = false;
    samples.forEach((sample, index) => {
      if (sample.newSegment) segmentPending = true;
      if (hasPosition(sample)) {
        if (!last || segmentPending) {
          last = sample;
          segmentPending = false;
        } else {
          const step = metresBetween(last, sample);
          if (step >= RADIAL_FILTER_M) {
            total += step;
            last = sample;
          }
        }
      }
      cumulative[index] = total;
    });
    return cumulative;
  }
  if (!samples.some((sample) => sample.distanceM !== undefined)) return null;
  let first: number | null = null;
  let total = 0;
  samples.forEach((sample, index) => {
    if (sample.distanceM !== undefined) {
      if (first === null) first = sample.distanceM;
      total = Math.max(total, sample.distanceM - first);
    }
    cumulative[index] = total;
  });
  return cumulative;
}

/**
 * Seconds spent moving: intervals of at most 30 s at walking pace or faster over a window of 10 s or more.
 * The interval before a new segment (a paused phone recording) is never moving.
 */
function movingSeconds(t: number[], cumulative: Float64Array | null, samples: readonly TrackSample[]): number {
  let moving = 0;
  const last = t.length - 1;
  for (let i = 0; i < last; i++) {
    const dt = t[i + 1] - t[i];
    if (dt > MAX_GAP_SEC || samples[i + 1].newSegment) continue;
    if (!cumulative) {
      moving += dt;
      continue;
    }
    // A window around the interval, inside its stretch of recording, widened on the side that keeps it centred.
    const middle = (t[i] + t[i + 1]) / 2;
    let a = i;
    let b = i + 1;
    while (t[b] - t[a] < MOVING_WINDOW_SEC) {
      const back = a > 0 && t[a] - t[a - 1] <= MAX_GAP_SEC;
      const forward = b < last && t[b + 1] - t[b] <= MAX_GAP_SEC;
      if (!back && !forward) break;
      if (back && (!forward || middle - t[a] <= t[b] - middle)) a--;
      else b++;
    }
    if ((cumulative[b] - cumulative[a]) / (t[b] - t[a]) >= MIN_MOVING_SPEED_MS) moving += dt;
  }
  return moving;
}

/** The best average speed over at least 5 s inside one stretch of recording, in m/s. */
function topSpeed(t: number[], cumulative: Float64Array): number {
  let best = 0;
  let k = 0;
  for (let i = 0; i < t.length; i++) {
    if (k < i) k = i;
    while (k < t.length - 1 && t[k] - t[i] < TOP_SPEED_WINDOW_SEC && t[k + 1] - t[k] <= MAX_GAP_SEC) k++;
    if (t[k] - t[i] < TOP_SPEED_WINDOW_SEC) continue;
    best = Math.max(best, (cumulative[k] - cumulative[i]) / (t[k] - t[i]));
  }
  return best;
}

/** Metres climbed: altitude averaged over 10 s, then each rise counted once it passes 2 m. */
function climbed(samples: TrackSample[]): number | null {
  const points = samples.flatMap((sample) => (sample.altM === undefined ? [] : [{ t: sample.t / 1000, alt: sample.altM }]));
  if (points.length === 0) return null;
  let from = 0;
  let to = 0;
  let sum = 0;
  let reference: number | null = null;
  let gain = 0;
  for (let i = 0; i < points.length; i++) {
    while (to < points.length && points[to].t <= points[i].t + ALTITUDE_WINDOW_SEC / 2) sum += points[to++].alt;
    while (points[from].t < points[i].t - ALTITUDE_WINDOW_SEC / 2) sum -= points[from++].alt;
    const smooth = sum / (to - from);
    if (reference === null) reference = smooth;
    else if (smooth > reference + CLIMB_THRESHOLD_M) {
      gain += smooth - reference;
      reference = smooth;
    } else if (smooth < reference - CLIMB_THRESHOLD_M) {
      reference = smooth;
    }
  }
  return Math.round(gain);
}

/** Adds `value` over [from, to) (milliseconds) to the grid's buckets, weighted by time. */
function spread(grid: TrackGrid, sums: Float64Array, cover: Float64Array, from: number, to: number, value: number) {
  const stepMs = grid.stepSec * 1000;
  let start = Math.max(from, grid.startMs);
  const end = Math.min(to, grid.startMs + grid.count * stepMs);
  let bucket = Math.floor((start - grid.startMs) / stepMs);
  while (start < end && bucket < grid.count) {
    const bucketEnd = Math.min(end, grid.startMs + (bucket + 1) * stepMs);
    sums[bucket] += value * (bucketEnd - start);
    cover[bucket] += bucketEnd - start;
    start = bucketEnd;
    bucket += 1;
  }
}

/**
 * One value a step, the time-weighted mean of what was recorded in it: each
 * sample's value holds until the next sample that has one, across gaps of up
 * to 30 s (watches that record every few seconds), and for one second before
 * a longer gap. A step with nothing recorded is null; no values at all is null.
 */
export function seriesOnGrid(samples: readonly TrackSample[], valueOf: (sample: TrackSample) => number | undefined, grid: TrackGrid): Array<number | null> | null {
  const points = samples.flatMap((sample) => {
    const value = valueOf(sample);
    return value === undefined ? [] : [{ t: sample.t, value }];
  });
  if (points.length === 0) return null;
  const sums = new Float64Array(grid.count);
  const cover = new Float64Array(grid.count);
  points.forEach((point, index) => {
    const next = points[index + 1];
    const to = next && next.t - point.t <= MAX_GAP_SEC * 1000 ? next.t : point.t + 1000;
    spread(grid, sums, cover, point.t, to, point.value);
  });
  return Array.from(sums, (sum, index) => (cover[index] > 0 ? sum / cover[index] : null));
}

/** Speed in each step from the distance covered in it, in tenths of a km/h; stops longer than 30 s are empty. */
function speedOnGrid(timesMs: number[], cumulative: Float64Array, grid: TrackGrid): SeriesValues {
  const metres = new Float64Array(grid.count);
  const cover = new Float64Array(grid.count);
  for (let i = 0; i < timesMs.length - 1; i++) {
    const dtMs = timesMs[i + 1] - timesMs[i];
    if (dtMs > MAX_GAP_SEC * 1000 || dtMs <= 0) continue;
    // Spread the interval's metres evenly over its time: a per-millisecond rate on the grid.
    spread(grid, metres, cover, timesMs[i], timesMs[i + 1], (cumulative[i + 1] - cumulative[i]) / dtMs);
  }
  return Array.from(metres, (sum, index) => {
    if (cover[index] <= 0) return null;
    const metresPerSecond = (sum / cover[index]) * 1000;
    return Math.min(MAX_SPEED_KMH * 10, Math.round(metresPerSecond * 36));
  });
}

const rounded = (values: Array<number | null> | null): SeriesValues | null =>
  values ? values.map((value) => (value === null ? null : Math.round(value))) : null;

/**
 * Douglas–Peucker with every point ranked by the tolerance at which it would
 * be dropped, in one pass: keeping the highest ranks gives exactly what the
 * algorithm keeps at the smallest tolerance that leaves at most `max` points.
 */
function simplifyRoute(points: Positioned[], max: number): Positioned[] {
  const lat0 = points[0].lat;
  const lon0 = points[0].lon;
  const cos0 = Math.cos((lat0 * Math.PI) / 180);
  const xy = points.map((point) => ({ x: (point.lon - lon0) * METRES_PER_DEGREE * cos0, y: (point.lat - lat0) * METRES_PER_DEGREE }));

  // Points closer than 3 m to the last one kept add nothing but jitter.
  const base = [0];
  let lastKept = xy[0];
  for (let i = 1; i < xy.length - 1; i++) {
    if ((xy[i].x - lastKept.x) ** 2 + (xy[i].y - lastKept.y) ** 2 >= RADIAL_FILTER_M ** 2) {
      base.push(i);
      lastKept = xy[i];
    }
  }
  if (xy.length > 1) base.push(xy.length - 1);

  const rank = new Float64Array(base.length).fill(-1);
  const order = new Float64Array(base.length);
  rank[0] = Infinity;
  rank[base.length - 1] = Infinity;
  let counter = 1;
  const stack: Array<[number, number, number]> = [[0, base.length - 1, Infinity]];
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [first, last, parentRank] = range;
    if (last - first < 2) continue;
    const a = xy[base[first]];
    const b = xy[base[last]];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const length2 = abx * abx + aby * aby;
    let worst = first + 1;
    let worstDistance = -1;
    for (let i = first + 1; i < last; i++) {
      const p = xy[base[i]];
      let distance: number;
      if (length2 === 0) {
        distance = (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
      } else {
        const along = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / length2));
        distance = (p.x - (a.x + along * abx)) ** 2 + (p.y - (a.y + along * aby)) ** 2;
      }
      if (distance > worstDistance) {
        worstDistance = distance;
        worst = i;
      }
    }
    // Nothing in this range is farther than the smallest tolerance: all of it is dropped at every
    // tolerance the route can use (and a straight line never costs a pass per point).
    if (worstDistance <= ROUTE_MIN_EPSILON_M ** 2) continue;
    const pointRank = Math.min(Math.sqrt(worstDistance), parentRank);
    rank[worst] = pointRank;
    order[worst] = counter++;
    stack.push([first, worst, pointRank], [worst, last, pointRank]);
  }

  const candidates = Array.from(base.keys()).filter((index) => rank[index] > ROUTE_MIN_EPSILON_M);
  // Highest rank first; at equal rank the point found first (a parent before its children).
  candidates.sort((a, b) => rank[b] - rank[a] || order[a] - order[b]);
  return candidates
    .slice(0, max)
    .sort((a, b) => a - b)
    .map((index) => points[base[index]]);
}

function routeOf(positioned: Positioned[]): Array<[number, number]> {
  if (positioned.length < 2) return [];
  const route: Array<[number, number]> = [];
  for (const point of simplifyRoute(positioned, MAX_ROUTE_POINTS)) {
    const lat = Math.round(point.lat * ROUTE_SCALE);
    const lon = Math.round(point.lon * ROUTE_SCALE);
    const previous = route[route.length - 1];
    if (!previous || previous[0] !== lat || previous[1] !== lon) route.push([lat, lon]);
  }
  return route;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** The largest value, without spreading a long array into arguments. */
const largest = (values: number[]) => values.reduce((best, value) => (value > best ? value : best), -Infinity);

/**
 * Reduces a recording. Throws `TrackFileError` for a recording that cannot be
 * a workout: under a minute, over 12 hours, or with an unset or future clock.
 */
export function reduceTrack(input: readonly TrackSample[], now: number = Date.now()): ReducedTrack {
  const normalized = normalizeSamples(input);
  // Records written before the watch's clock was set (dated 1989 or 1990) are dropped, not the file.
  const dated = normalized.filter((sample) => sample.t >= EARLIEST_TRACK_MS);
  if (dated.length < 2 && dated.length < normalized.length) {
    throw new TrackFileError("This file's clock was not set, so its date cannot be read.");
  }
  const samples = withoutSpikes(dated);
  if (samples.length < 2) throw new TrackFileError("This file has no recorded points.");
  const firstMs = samples[0].t;
  const lastMs = samples[samples.length - 1].t;
  if (lastMs > now + FUTURE_SLACK_MS) throw new TrackFileError("This file's times are in the future. Check the watch's clock.");
  const durationSec = Math.round((lastMs - firstMs) / 1000);
  if (durationSec < MIN_TRACK_SECONDS) throw new TrackFileError("This recording is shorter than a minute.");
  if (durationSec > MAX_TRACK_SECONDS) throw new TrackFileError("This recording is longer than 12 hours.");

  const positioned = samples.filter(hasPosition);
  // Distance from positions when at least half the samples have one (a stray fix on an indoor ride is
  // not a route). Sparser positions that still cover half the recording (a watch saving battery with a
  // fix every few seconds) keep the route; the distance is then the device's own count when it has one.
  const densePositions = positioned.length >= 2 && positioned.length * 2 >= samples.length;
  const positionsSpanMs = positioned.length >= 2 ? positioned[positioned.length - 1].t - positioned[0].t : 0;
  const keepRoute = densePositions || (positioned.length >= 2 && positionsSpanMs * 2 >= lastMs - firstMs);
  const distanceFromPositions = densePositions || (keepRoute && !samples.some((sample) => sample.distanceM !== undefined));
  const timesMs = samples.map((sample) => sample.t);
  const t = timesMs.map((ms) => ms / 1000);
  const cumulative = cumulativeDistance(samples, distanceFromPositions);
  const distanceM = cumulative ? Math.round(cumulative[cumulative.length - 1]) : 0;
  const movingSec = Math.round(movingSeconds(t, cumulative, samples));
  const avgSpeedMs = distanceM > 0 && movingSec > 0 ? distanceM / movingSec : null;
  const topSpeedMs = cumulative && distanceM > 0 ? Math.max(topSpeed(t, cumulative), avgSpeedMs ?? 0) : null;

  const heartRates = samples.flatMap((sample) => (sample.hr === undefined ? [] : [sample.hr]));
  const powers = samples.flatMap((sample) => (sample.powerW === undefined ? [] : [sample.powerW]));
  const totals: TrackTotals = {
    durationSec,
    movingSec,
    distanceM,
    elevationGainM: climbed(samples),
    avgHr: heartRates.length > 0 ? Math.round(mean(heartRates)) : null,
    maxHr: heartRates.length > 0 ? largest(heartRates) : null,
    avgPowerW: powers.length > 0 ? Math.round(mean(powers)) : null,
    avgSpeedKmh: avgSpeedMs === null ? null : Math.min(MAX_SPEED_KMH, round1(avgSpeedMs * 3.6)),
    maxSpeedKmh: topSpeedMs === null ? null : Math.min(MAX_SPEED_KMH, round1(topSpeedMs * 3.6)),
  };

  const grid: TrackGrid = { startMs: firstMs, ...gridSizeFor(durationSec) };
  return {
    grid,
    totals,
    route: keepRoute ? routeOf(positioned) : [],
    series: {
      altM: rounded(seriesOnGrid(samples, (sample) => sample.altM, grid)),
      hr: rounded(seriesOnGrid(samples, (sample) => sample.hr, grid)),
      speed: cumulative && distanceM > 0 ? speedOnGrid(timesMs, cumulative, grid) : null,
      powerW: rounded(seriesOnGrid(samples, (sample) => sample.powerW, grid)),
    },
  };
}

/** Heart rate from another recording, placed on a stored track's grid ("Add heart rate from a file"). */
export function heartRateOnGrid(
  input: readonly TrackSample[],
  grid: TrackGrid
): { hr: SeriesValues; covered: number; avgHr: number | null; maxHr: number | null } {
  const samples = normalizeSamples(input);
  const hr = rounded(seriesOnGrid(samples, (sample) => sample.hr, grid)) ?? Array.from({ length: grid.count }, () => null);
  const endMs = grid.startMs + grid.count * grid.stepSec * 1000;
  const inside = samples.flatMap((sample) => (sample.hr !== undefined && sample.t >= grid.startMs && sample.t < endMs ? [sample.hr] : []));
  return {
    hr,
    covered: hr.filter((value) => value !== null).length,
    avgHr: inside.length > 0 ? Math.round(mean(inside)) : null,
    maxHr: inside.length > 0 ? largest(inside) : null,
  };
}

/**
 * The activity a file suggests: a ride with a route is outdoors, one without
 * (or one the file calls indoor) indoors; runs and walks are themselves;
 * anything else is a ride, outdoors when it has a route.
 */
export function suggestActivity(track: Pick<ParsedTrack, "sport" | "indoor">, reduced: Pick<ReducedTrack, "route">): ActivityKey {
  const outdoors = reduced.route.length > 0 && !track.indoor;
  if (track.sport === "run") return "run";
  if (track.sport === "walk") return "walk";
  return outdoors ? "ride_outdoor" : "ride_indoor";
}
