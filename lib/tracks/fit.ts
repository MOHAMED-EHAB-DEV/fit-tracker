import FitParser from "fit-file-parser";
import { finishTrack } from "@/lib/tracks/parse-xml";
import { TrackFileError, type ParsedTrack, type TrackSample, type TrackSport } from "@/lib/tracks/types";

/**
 * A FIT file (Garmin's binary format, also written by Polar, COROS, Suunto,
 * Wahoo and others), read with `fit-file-parser` (MIT). This module is loaded
 * with `import()` only when a FIT file is read, so the parser (about 300 KB
 * minified and 60 KB compressed, mostly the FIT profile) stays out of every
 * other page.
 *
 * Only the records are read: time, position, altitude, heart rate, power and
 * distance. The file's own summary (session and lap totals) is ignored, so a
 * FIT file gives the same totals as a TCX or GPX file of the same ride.
 */

const INDOOR_SUB_SPORTS = new Set(["indoor_cycling", "spin", "virtual_activity", "treadmill", "indoor_running", "indoor_walking", "e_bike_fitness"]);

function sportOf(value: unknown): TrackSport | null {
  if (value === undefined || value === null) return null;
  if (value === "cycling" || value === "e_biking") return "ride";
  if (value === "running") return "run";
  if (value === "walking" || value === "hiking") return "walk";
  return "other";
}

const timeOf = (value: unknown): number | undefined =>
  value instanceof Date && Number.isFinite(value.getTime()) ? value.getTime() : undefined;

export async function parseFit(bytes: Uint8Array): Promise<ParsedTrack> {
  // The parser takes an ArrayBuffer: copy exactly the file's bytes out of the view.
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  let data: Awaited<ReturnType<FitParser["parseAsync"]>>;
  try {
    data = await new FitParser({ force: true, mode: "list" }).parseAsync(buffer);
  } catch {
    throw new TrackFileError("This FIT file could not be read.");
  }

  const samples: TrackSample[] = [];
  for (const record of data.records ?? []) {
    const t = timeOf(record.timestamp);
    if (t === undefined) continue;
    samples.push({
      t,
      lat: record.position_lat,
      lon: record.position_long,
      altM: record.enhanced_altitude ?? record.altitude,
      hr: record.heart_rate,
      powerW: record.power,
      distanceM: record.distance,
    });
  }

  const session = data.sessions?.[0];
  const sportMessage = data.sports?.[0];
  const sport = session?.sport ?? sportMessage?.sport;
  const subSport = session?.sub_sport ?? sportMessage?.sub_sport;
  const indoor = sport === "fitness_equipment" || (typeof subSport === "string" && INDOOR_SUB_SPORTS.has(subSport));
  return finishTrack("fit", sportOf(sport), samples, indoor);
}
