import mongoose from "mongoose";
import { route, ok } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { cardioLogSchema } from "@/lib/validation/workouts";
import { logCardioSession } from "@/lib/workouts/sessions";

/** Logs a cardio session that already happened (the "Add cardio" form), finished in one request. */
export const POST = route(
  { body: cardioLogSchema, rateLimit: RATE_LIMITS.writePerMinute },
  async ({ session, body }) => {
    // The form's request id becomes the session's id: a retry of the same values finds it.
    const { requestId, ...log } = body;
    const result = await logCardioSession(session, log, {
      source: "form",
      ...(requestId ? { sessionId: new mongoose.Types.ObjectId(requestId) } : {}),
    });
    return ok(result, { status: 201 });
  }
);
