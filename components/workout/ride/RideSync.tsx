"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useToast } from "@/components/ui/Toast";
import { rideActivityLabel } from "@/components/workout/ride/ride-format";
import { publishRide } from "@/components/workout/ride/ride-store";
import { clearPendingRecording, readPendingRecording, reduceRecording, saveRecording } from "@/components/workout/ride/save-recording";
import { useUser } from "@/context/UserContext";
import { ApiError } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { discardNativeRide, getNativeRideState, hasRideRecording, readNativeRideTrack } from "@/services/webview-bridge";

/** Answers that will not change on a second try: the recording cannot be saved this way. */
const isFinalRefusal = (err: unknown) =>
  err instanceof ApiError && !err.offline && err.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status);

/**
 * Sends a recording the rider saved while offline (docs/design/CYCLING.md,
 * Phase 6: "Offline, the recording waits on the phone and is sent at the next
 * opening"): when the app opens, comes back to the front, or the connection
 * returns. Only a recording marked by Save, for the account that recorded it.
 * The Record screen offers "Send now" itself, so nothing is sent from there.
 */
export function RideSync() {
  const pathname = usePathname();
  const { user } = useUser();
  const { toast } = useToast();
  const userId = user?._id ? String(user._id) : null;
  const isRunning = useRef(false);
  const isRecordScreen = pathname === "/workouts/gps";

  useEffect(() => {
    if (!userId || isRecordScreen) return;

    const sync = async () => {
      if (isRunning.current || !navigator.onLine || !hasRideRecording()) return;
      const pending = readPendingRecording();
      if (!pending || pending.owner !== userId) return;
      const state = getNativeRideState();
      if (!state) return;
      if (state.id !== pending.id || state.state === "idle") {
        // The recording was saved or discarded since: nothing waits any more.
        clearPendingRecording();
        return;
      }
      if (state.state !== "finished" || state.owner !== userId) return;

      isRunning.current = true;
      try {
        const recording = readNativeRideTrack();
        if (!recording || recording.id !== pending.id) return;
        const reduced = await reduceRecording(recording);
        if (!reduced.track) {
          // It cannot be saved; the Record screen says why and offers Discard.
          clearPendingRecording();
          return;
        }
        await saveRecording({ id: pending.id, activity: pending.activity, effort: pending.effort, track: reduced.track });
        clearPendingRecording();
        publishRide(discardNativeRide());
        markDashboardStale();
        toast(`${rideActivityLabel(state)} saved`, "success");
      } catch (err) {
        // Offline again, or the server failed: it stays marked for the next opening.
        if (isFinalRefusal(err)) clearPendingRecording();
      } finally {
        isRunning.current = false;
      }
    };

    void sync();
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const onOnline = () => void sync();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [userId, isRecordScreen, toast]);

  return null;
}

export default RideSync;
