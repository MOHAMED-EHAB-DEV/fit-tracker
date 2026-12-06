/**
 * "Before your first recording" (docs/design/CYCLING.md, Phase 6): the plan's
 * draft, word for word, for the owner to review. Every sentence has to stay
 * true of the system; tests/ride.bridge.test.ts compares it with the plan.
 */
export const RIDE_INTRO = {
  title: "Before your first recording",
  paragraphs: [
    "FitTracker uses your phone's GPS only while you record a ride, run or walk. That includes when the screen is off.",
    "Recording stops when you finish or discard it.",
    "The route is saved with the workout. It stays private to your account and is never shared publicly.",
    "The AI Coach never gets your route, only totals such as time, distance and effort.",
    "Delete the workout and its route is deleted. Delete your account and every route is deleted.",
  ],
  continueLabel: "Continue",
  notNowLabel: "Not now",
} as const;

// Shown once per phone: Continue marks it read.
const INTRO_KEY = "ft:ride-intro-read";

export function isRideIntroRead(): boolean {
  try {
    return window.localStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

export function markRideIntroRead(): void {
  try {
    window.localStorage.setItem(INTRO_KEY, "1");
  } catch {
    // Storage blocked: the screen shows again next time, which is harmless.
  }
}
