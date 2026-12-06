import { normalizeSamples } from "@/lib/tracks/samples";
import { TrackFileError, type ParsedTrack, type TrackSample, type TrackSport } from "@/lib/tracks/types";

/**
 * GPX and TCX, read with a small tag scanner instead of an XML parser, so the
 * same code runs in the browser and in the tests (no DOM there) and no
 * package is needed. Only the few elements a ride needs are read; any
 * namespace prefix is accepted ("gpxtpx:hr", "ns3:Watts").
 */

const PREFIX = "(?:[\\w.-]+:)?";

interface Block {
  /** The opening tag's attributes. */
  open: string;
  body: string;
}

const blockPattern = (name: string, flags: string) =>
  new RegExp(`<${PREFIX}${name}\\b([^>]*)>([\\s\\S]*?)</${PREFIX}${name}\\s*>`, flags);

/** Every `<name …>…</name>` block (any prefix), in order. */
function blocks(xml: string, name: string): Block[] {
  const pattern = blockPattern(name, "gi");
  const found: Block[] = [];
  for (let match = pattern.exec(xml); match; match = pattern.exec(xml)) found.push({ open: match[1], body: match[2] });
  return found;
}

/** The first `<name …>…</name>` block (any prefix), or null. */
function firstBlock(xml: string, name: string): Block | null {
  const match = blockPattern(name, "i").exec(xml);
  return match ? { open: match[1], body: match[2] } : null;
}

/** The attributes of the first `<name …>` opening tag (any prefix), or null. */
function openingTag(xml: string, name: string): string | null {
  const match = new RegExp(`<${PREFIX}${name}\\b([^>]*)>`, "i").exec(xml);
  return match ? match[1] : null;
}

/** The text of the first `<name>` element (any prefix), or null. */
function childText(xml: string, name: string): string | null {
  const match = new RegExp(`<${PREFIX}${name}\\b[^>]*>([^<]*)</${PREFIX}${name}\\s*>`, "i").exec(xml);
  return match ? match[1].trim() : null;
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag);
  return match ? match[1].trim() : null;
}

function numberOf(text: string | null): number | undefined {
  if (text === null || text === "") return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

function timeOf(text: string | null): number | undefined {
  if (!text) return undefined;
  const value = Date.parse(text);
  return Number.isFinite(value) ? value : undefined;
}

function sportOf(text: string | null): TrackSport | null {
  if (!text) return null;
  const value = text.trim().toLowerCase();
  // Strava writes numbers in GPX: 1 ride, 9 run, 10 walk (and 4 hike).
  if (/bik|cycl|ride|^1$/.test(value)) return "ride";
  if (/run|^9$/.test(value)) return "run";
  if (/walk|hik|^10$|^4$/.test(value)) return "walk";
  return "other";
}

/** Activity types that say the ride was indoors (Strava writes "VirtualRide", others "indoor_cycling"). */
const INDOOR_TYPE = /indoor|virtual|trainer|spin/i;

/** Normalizes the samples and refuses a file with fewer than two usable points. Shared with the FIT reader. */
export function finishTrack(format: ParsedTrack["format"], sport: TrackSport | null, samples: TrackSample[], indoor = false): ParsedTrack {
  const clean = normalizeSamples(samples);
  if (clean.length < 2) throw new TrackFileError("This file has no recorded points.");
  return { format, sport, indoor, samples: clean };
}

/** A GPX file: track points with time, position, elevation and the usual heart-rate and power extensions. */
export function parseGpx(xml: string): ParsedTrack {
  if (!/<gpx\b/i.test(xml)) throw new TrackFileError("This is not a GPX file.");
  const samples: TrackSample[] = [];
  const pointPattern = new RegExp(`<${PREFIX}trkpt\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)</${PREFIX}trkpt\\s*>)`, "gi");
  for (let match = pointPattern.exec(xml); match; match = pointPattern.exec(xml)) {
    const body = match[2] ?? "";
    const t = timeOf(childText(body, "time"));
    if (t === undefined) continue;
    samples.push({
      t,
      lat: numberOf(attribute(match[1], "lat")),
      lon: numberOf(attribute(match[1], "lon")),
      altM: numberOf(childText(body, "ele")),
      hr: numberOf(childText(body, "hr") ?? childText(body, "heartrate")),
      powerW: numberOf(childText(body, "power") ?? childText(body, "PowerInWatts") ?? childText(body, "watts")),
    });
  }
  // The activity type sits in the track's head, before its first segment.
  const head = new RegExp(`<${PREFIX}trk\\b[^>]*>([\\s\\S]*?)<${PREFIX}trkseg\\b`, "i").exec(xml);
  const type = head ? childText(head[1], "type") : null;
  return finishTrack("gpx", sportOf(type), samples, INDOOR_TYPE.test(type ?? ""));
}

/** A TCX file (Garmin's Training Center): trackpoints with time, position, altitude, distance, heart rate and watts. */
export function parseTcx(xml: string): ParsedTrack {
  if (!/<TrainingCenterDatabase\b/i.test(xml)) throw new TrackFileError("This is not a TCX file.");
  const activity = openingTag(xml, "Activity");
  const samples: TrackSample[] = [];
  for (const point of blocks(xml, "Trackpoint")) {
    const t = timeOf(childText(point.body, "Time"));
    if (t === undefined) continue;
    const heartRate = firstBlock(point.body, "HeartRateBpm");
    samples.push({
      t,
      lat: numberOf(childText(point.body, "LatitudeDegrees")),
      lon: numberOf(childText(point.body, "LongitudeDegrees")),
      altM: numberOf(childText(point.body, "AltitudeMeters")),
      distanceM: numberOf(childText(point.body, "DistanceMeters")),
      hr: heartRate ? numberOf(childText(heartRate.body, "Value")) : undefined,
      powerW: numberOf(childText(point.body, "Watts")),
    });
  }
  return finishTrack("tcx", sportOf(activity ? attribute(activity, "Sport") : null), samples);
}
