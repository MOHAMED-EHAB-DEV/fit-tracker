import type { Metadata } from "next";
import { requirePageSession } from "@/lib/auth/session";
import { availableCardioActivities } from "@/lib/workouts/cardio-catalog";
import { getActiveSession } from "@/lib/workouts/sessions";
import { NATIVE_RIDE_ACTIVITIES } from "@/services/webview-bridge";
import { RecordScreen } from "@/components/workout/ride/RecordScreen";

export const metadata: Metadata = {
  title: "Record",
  description: "Record a ride, run or walk with your phone's GPS in the Android app.",
};

/** Record a ride, run or walk with the Android app's GPS (docs/design/CYCLING.md, Phase 6). */
export default async function RecordPage() {
  const session = await requirePageSession();
  const [active, cardio] = await Promise.all([getActiveSession(session.userId), availableCardioActivities()]);
  return (
    <RecordScreen
      activities={NATIVE_RIDE_ACTIVITIES.filter((key) => cardio.has(key))}
      activeWorkout={active ? { id: active.id, name: active.name } : null}
    />
  );
}
