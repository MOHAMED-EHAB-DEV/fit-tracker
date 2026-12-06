import { CARDIO_LIMITS } from "@/lib/workouts/cardio-limits";
import type { TrackSample } from "@/lib/tracks/types";

/** Altitudes outside this range are read as missing (a lost barometer, a bad fix). */
const ALTITUDE_RANGE_M = { min: -500, max: 9000 } as const;

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/**
 * Samples in time order, one per moment, with every value checked and on one
 * grid: positions to six decimals (about 10 cm), altitude to a tenth of a
 * metre, heart rate and power in whole numbers. The grid makes a FIT file
 * (positions in semicircles) and a GPX or TCX file of the same ride read
 * exactly alike. A value out of range is dropped, not the sample.
 */
export function normalizeSamples(samples: readonly TrackSample[]): TrackSample[] {
  const byTime = new Map<number, TrackSample>();
  for (const sample of samples) {
    if (!finite(sample.t)) continue;
    const clean: TrackSample = { t: Math.round(sample.t) };
    if (finite(sample.lat) && finite(sample.lon) && Math.abs(sample.lat) <= 90 && Math.abs(sample.lon) <= 180) {
      // (0, 0) is a device with no fix, not a ride in the Gulf of Guinea.
      if (sample.lat !== 0 || sample.lon !== 0) {
        clean.lat = round(sample.lat, 6);
        clean.lon = round(sample.lon, 6);
      }
    }
    if (finite(sample.altM) && sample.altM >= ALTITUDE_RANGE_M.min && sample.altM <= ALTITUDE_RANGE_M.max) {
      clean.altM = round(sample.altM, 1);
    }
    if (finite(sample.hr) && sample.hr >= CARDIO_LIMITS.heartRate.min && sample.hr <= CARDIO_LIMITS.heartRate.max) {
      clean.hr = Math.round(sample.hr);
    }
    if (finite(sample.powerW) && sample.powerW >= CARDIO_LIMITS.powerW.min && sample.powerW <= CARDIO_LIMITS.powerW.max) {
      clean.powerW = Math.round(sample.powerW);
    }
    if (finite(sample.distanceM) && sample.distanceM >= 0 && sample.distanceM <= CARDIO_LIMITS.distanceM.max) {
      clean.distanceM = round(sample.distanceM, 1);
    }
    if (sample.newSegment === true) clean.newSegment = true;
    // Two records of one moment (a lap marker and a record) become one.
    const existing = byTime.get(clean.t);
    byTime.set(clean.t, existing ? { ...existing, ...clean } : clean);
  }
  return Array.from(byTime.values()).sort((a, b) => a.t - b.t);
}
