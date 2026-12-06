import { route, ok } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { weeklyScheduleSchema } from "@/lib/validation/workouts";
import { getWeekPlan, setWeeklySchedule } from "@/lib/workouts/schedule";

// The days, plus the week's hints ("Usually better: ..."), so the Train tab can redraw both after a save.
export const GET = route({}, async ({ session }) => {
  return ok(await getWeekPlan(session.userId, session.weekStartDay, session.timezone));
});

export const PUT = route(
  { body: weeklyScheduleSchema, rateLimit: RATE_LIMITS.writePerMinute },
  async ({ session, body }) => {
    await setWeeklySchedule(session.userId, body.days);
    return ok(await getWeekPlan(session.userId, session.weekStartDay, session.timezone));
  }
);
