import { parseGpx, parseTcx } from "@/lib/tracks/parse-xml";
import { TrackFileError, type ParsedTrack } from "@/lib/tracks/types";

/**
 * Reads a watch file in the browser: FIT, TCX or GPX, gzip-compressed or not
 * (Strava's bulk export gives `.fit.gz` and `.gpx.gz`). The format is read from
 * the content, not the name, because phones rename files and drop extensions.
 * Nothing here uploads anything: the caller reduces the result first.
 */

/** A long ride's FIT file is a few megabytes and its GPX a few tens; anything larger is not a ride. */
export const MAX_TRACK_FILE_BYTES = 64 * 1024 * 1024;

const TOO_LARGE = "This file is too large to be a workout (over 64 MB).";
const NOT_A_TRACK = "This is not a FIT, TCX or GPX file.";
/** Garmin Connect's "Export Original" gives a zip holding the FIT file. */
const ZIPPED = "This is a zip file. Unzip it first, then choose the FIT, TCX or GPX file inside.";

/** A FIT file says ".FIT" in bytes 8 to 11 of its header. */
const isFit = (bytes: Uint8Array) =>
  bytes.length >= 14 && bytes[8] === 0x2e && bytes[9] === 0x46 && bytes[10] === 0x49 && bytes[11] === 0x54;

const isGzip = (bytes: Uint8Array) => bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

/** "PK", then 3 and 4: a zip file's first header. */
const isZip = (bytes: Uint8Array) =>
  bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

/** Unpacks gzip with the browser's own stream (Node has it too), stopping at the size limit. */
async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new TrackFileError("This browser cannot open compressed files. Unpack the file first.");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    const reader = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_TRACK_FILE_BYTES) {
        await reader.cancel();
        throw new TrackFileError(TOO_LARGE);
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof TrackFileError) throw err;
    throw new TrackFileError("This compressed file could not be opened.");
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function decodeText(bytes: Uint8Array): string {
  // A byte-order mark says UTF-16; everything else is read as UTF-8 (which covers ASCII).
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

/** Reads the bytes of a watch file. Throws `TrackFileError` with a message to show when it cannot. */
export async function readTrackBytes(input: Uint8Array): Promise<ParsedTrack> {
  if (input.byteLength > MAX_TRACK_FILE_BYTES) throw new TrackFileError(TOO_LARGE);
  const bytes = isGzip(input) ? await gunzip(input) : input;

  if (isFit(bytes)) {
    const { parseFit } = await import("@/lib/tracks/fit");
    return parseFit(bytes);
  }

  // The root element comes after the XML declaration and perhaps a comment or two; the whole file
  // is decoded only once its start says it is one of the two.
  const head = decodeText(bytes.subarray(0, 4096));
  if (/<TrainingCenterDatabase\b/i.test(head)) return parseTcx(decodeText(bytes));
  if (/<gpx\b/i.test(head)) return parseGpx(decodeText(bytes));
  throw new TrackFileError(isZip(bytes) ? ZIPPED : NOT_A_TRACK);
}

/** Reads a file the user chose. */
export async function readTrackFile(file: Blob): Promise<ParsedTrack> {
  if (file.size > MAX_TRACK_FILE_BYTES) throw new TrackFileError(TOO_LARGE);
  return readTrackBytes(new Uint8Array(await file.arrayBuffer()));
}
