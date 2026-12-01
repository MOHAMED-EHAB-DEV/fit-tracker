import { route, ok } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { guidePatchSchema } from "@/lib/validation/guide";
import { applyGuidePatch, evaluateGuide } from "@/lib/guide/progress";

/**
 * The getting-started guide (lib/guide).
 * GET:   { guide: { steps, done, total, next, hidden, complete } }
 * PATCH: exactly one of { visit }, { skip }, { unskip }, { hidden }; answers like GET.
 */

export const GET = route({}, async ({ session }) => {
  return ok({ guide: await evaluateGuide(session.userId) });
});

export const PATCH = route(
  { body: guidePatchSchema, rateLimit: RATE_LIMITS.writePerMinute },
  async ({ session, body }) => {
    return ok({ guide: await applyGuidePatch(session.userId, body) });
  }
);
