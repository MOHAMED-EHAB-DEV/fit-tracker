import { ok, route } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { applyWeek } from "@/lib/training/week-apply";
import { weekApplySchema } from "@/lib/validation/training";

/**
 * "Apply week": creates the routines the week's blocks need (once per block)
 * and saves the plan for every day. Answers with the saved week and its hints,
 * like the week plan's PUT. Safe to repeat.
 */
export const POST = route({ body: weekApplySchema, rateLimit: RATE_LIMITS.writePerMinute }, async ({ session, body }) => {
  return ok(
    await applyWeek(
      { userId: session.userId, weekStartDay: session.weekStartDay, timezone: session.timezone, weightUnit: session.weightUnit },
      body
    )
  );
});
