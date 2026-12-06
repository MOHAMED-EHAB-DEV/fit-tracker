import { route, ok } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { addHeartRateFromFile } from "@/lib/tracks/import";
import { objectId } from "@/lib/validation/common";
import { trackHeartRateSchema, type TrackHeartRateInput } from "@/lib/validation/tracks";

type Params = { id: string };

/**
 * "Add heart rate from a file": heart rate the browser read from a watch file
 * and placed on the recorded workout's own grid. The route and the distance
 * stay as they are.
 */
export const POST = route<TrackHeartRateInput, undefined, Params>(
  { body: trackHeartRateSchema, rateLimit: RATE_LIMITS.writePerMinute },
  async ({ session, params, body }) =>
    ok({ session: await addHeartRateFromFile(session, objectId.parse(params.id), body) })
);
