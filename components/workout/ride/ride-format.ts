import { activityOf } from "@/lib/workouts/activities";
import type { NativeRideState } from "@/services/webview-bridge";

/** "4.25" under 10 km, "12.4" above. */
export const formatRideKm = (metres: number) => (metres / 1000).toFixed(metres < 10_000 ? 2 : 1);

export const rideActivityLabel = (ride: Pick<NativeRideState, "activity">) => activityOf(ride.activity)?.label ?? "Recording";

/** Average moving speed in km/h, once there is enough of the recording to say. */
export function rideAverageKmh(ride: Pick<NativeRideState, "distanceM" | "movingSec">): number | null {
  if (ride.movingSec < 10 || ride.distanceM <= 0) return null;
  return (ride.distanceM / ride.movingSec) * 3.6;
}

/** What the recording is doing, in a word or two. */
export function rideStatusLabel(ride: NativeRideState): string {
  switch (ride.state) {
    case "paused":
      return "Paused";
    case "finished":
      return "Not saved yet";
    case "interrupted":
      return "Recording stopped";
    case "recording":
      if (ride.gps === "off") return "Location is off";
      if (ride.gps !== "ok") return "Waiting for GPS";
      return ride.autoPaused ? "Auto-paused" : "Recording";
    default:
      return "";
  }
}
