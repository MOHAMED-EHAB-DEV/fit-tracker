import { TrackFileError, type ParsedTrack } from "@/lib/tracks/types";

/**
 * What the file inputs of "Import a file" and "Add heart rate from a file"
 * accept. Extensions for desktop browsers; MIME types as well because the
 * Android app's chooser turns this list into MIME types and drops extensions
 * it does not know (FIT and TCX files usually arrive as
 * `application/octet-stream`), so FIT files are never hidden on a phone.
 */
export const TRACK_FILE_ACCEPT = [
  ".fit",
  ".tcx",
  ".gpx",
  ".gz",
  "application/octet-stream",
  "application/vnd.ant.fit",
  "application/gpx+xml",
  "application/vnd.garmin.tcx+xml",
  "application/xml",
  "text/xml",
  "application/gzip",
].join(",");

const UNREADABLE = "This file could not be read. Try again, or choose another file.";

/**
 * Reads a chosen watch file in the browser. The reading code, and the FIT
 * parser behind it, load only now, when a file has been chosen. Show what it
 * throws with `trackFileMessage`.
 */
export async function readChosenTrackFile(file: File): Promise<ParsedTrack> {
  const { readTrackFile } = await import("@/lib/tracks/read-file");
  return readTrackFile(file);
}

/**
 * The message for anything reading or reducing a file threw: the reader's own
 * message, or a general one (the reading code failed to load, for example).
 */
export function trackFileMessage(err: unknown): string {
  return err instanceof TrackFileError ? err.message : UNREADABLE;
}
