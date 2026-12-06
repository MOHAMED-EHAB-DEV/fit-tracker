import { useSyncExternalStore } from "react";
import {
  NATIVE_RIDE_EVENT,
  getNativeRideState,
  hasRideRecording,
  parseNativeRideState,
  type NativeRideState,
} from "@/services/webview-bridge";

/**
 * The phone's recording as the page knows it: the app's last answer or event
 * (docs/design/CYCLING.md, Phase 6). One store for every screen, so the
 * Record screen, the bar above the tab bar and the background sync agree.
 * Read again whenever the app comes back to the front.
 */

let current: NativeRideState | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Takes the app's answer to a call (start, pause, finish...) as the current state. */
export function publishRide(state: NativeRideState | null): void {
  if (!state) return;
  current = state;
  emit();
}

/** Asks the app again. */
export function refreshRide(): void {
  if (hasRideRecording()) publishRide(getNativeRideState());
}

function onRideEvent(event: Event) {
  publishRide(parseNativeRideState((event as CustomEvent<unknown>).detail));
}

function onVisibility() {
  if (document.visibilityState === "visible") refreshRide();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener(NATIVE_RIDE_EVENT, onRideEvent);
    document.addEventListener("visibilitychange", onVisibility);
    if (hasRideRecording()) current = getNativeRideState() ?? current;
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener(NATIVE_RIDE_EVENT, onRideEvent);
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}

// Read from the app at the first render after hydration, before any subscription: a page opened from the
// recording's notification shows the recording at once, not the start screen first.
const getSnapshot = () => {
  if (current === null && hasRideRecording()) current = getNativeRideState();
  return current;
};
const getServerSnapshot = () => null;

/** The recording, or null on the web, in an app that cannot record, and during the first render. */
export function useNativeRide(): NativeRideState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

const subscribeNever = () => () => undefined;
const unknownOnServer = () => null;

/**
 * True inside an app that can record, false on the web and in older apps. Null while the server renders
 * and the page hydrates, when it is not known yet: a screen then claims neither.
 */
export function useRideSupport(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribeNever, hasRideRecording, unknownOnServer);
}

/** A recording that belongs on this user's screens: there is one, and this user started it. */
export function isOwnRide(ride: NativeRideState | null, userId: string | null | undefined): ride is NativeRideState {
  return Boolean(ride && userId && ride.state !== "idle" && ride.owner === userId);
}
