import { route, ok } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { importTrack } from "@/lib/tracks/import";
import { trackImportSchema } from "@/lib/validation/tracks";

/**
 * "Import a file": a watch file the browser read and reduced (never the file
 * itself) becomes a cardio session with its track. 409 with the matching
 * workout when it is already in the history, unless `force`. A recording made
 * by the Android app is saved here too, with source "gps" (Phase 6).
 */
export const POST = route(
  { body: trackImportSchema, rateLimit: RATE_LIMITS.writePerMinute, maxBodyBytes: 128 * 1024 },
  async ({ session, body }) => ok(await importTrack(session, body), { status: 201 })
);
