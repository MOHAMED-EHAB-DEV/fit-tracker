"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HERO_NUMBER, HINT, META, METRIC_ROW, PlainValue, QUIET_ACTION, ROW_LABEL } from "@/components/ui/Metric";
import { useToast } from "@/components/ui/Toast";
import { EffortPicker } from "@/components/workout/cardio/EffortPicker";
import { BatterySheet } from "@/components/workout/ride/BatterySheet";
import { formatRideKm, rideActivityLabel, rideAverageKmh, rideStatusLabel } from "@/components/workout/ride/ride-format";
import { RIDE_INTRO, isRideIntroRead, markRideIntroRead } from "@/components/workout/ride/ride-intro";
import { isOwnRide, publishRide, useNativeRide, useRideSupport } from "@/components/workout/ride/ride-store";
import {
  clearPendingRecording,
  markPendingRecording,
  readPendingRecording,
  reduceRecording,
  saveRecording,
} from "@/components/workout/ride/save-recording";
import { useUser } from "@/context/UserContext";
import { useIsNativeApp } from "@/hooks/useIsNativeApp";
import { ApiError, api, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { formatDateString, formatTimeInZone, localDateString } from "@/lib/time";
import { formatDuration, formatDurationShort } from "@/lib/workouts/calc";
import { activityOf } from "@/lib/workouts/activities";
import { cn } from "@/lib/utils";
import type { ReducedTrack } from "@/lib/tracks/types";
import {
  discardNativeRide,
  finishNativeRide,
  openNativeAppSettings,
  pauseNativeRide,
  readNativeRideTrack,
  resumeNativeRide,
  startNativeRide,
  type NativeRideActivity,
  type NativeRideState,
} from "@/services/webview-bridge";

export interface RecordScreenProps {
  /** The activities the phone records that can be logged (an activity an admin archived is left out). */
  activities: NativeRideActivity[];
  /** The gym workout or log that is open: one thing at a time. */
  activeWorkout: { id: string; name: string } | null;
}

const NO_ANSWER = "The app did not answer. Close it, open it again and try again.";

type RideProblem = { message: string; settings: boolean };

/**
 * Record a ride, run or walk with the phone's GPS (docs/design/CYCLING.md,
 * Phase 6). The Android app records; this screen starts it, shows it and
 * saves it. Only an app whose bridge has every recording function shows
 * Record; the web and older apps say why there is none.
 */
export function RecordScreen({ activities, activeWorkout }: RecordScreenProps) {
  const supported = useRideSupport();
  const isNative = useIsNativeApp();
  const ride = useNativeRide();
  const { user } = useUser();
  const userId = user?._id ? String(user._id) : null;
  // Saved: the screen waits for the workout page instead of offering a new recording.
  const [isLeaving, setIsLeaving] = useState(false);
  const own = isOwnRide(ride, userId) ? ride : null;

  let title = "Record";
  let body: React.ReactNode;
  if (isLeaving) {
    body = <p className={META}>Saved. Opening the workout…</p>;
  } else if (supported === null) {
    // Server rendering and hydration: whether this is the app is not known yet, so nothing is claimed.
    body = null;
  } else if (!supported) {
    body = <NotSupported isNative={isNative} />;
  } else if (own && (own.state === "recording" || own.state === "paused")) {
    title = rideActivityLabel(own);
    body = <LiveRecording ride={own} />;
  } else if (own && own.state === "interrupted") {
    title = rideActivityLabel(own);
    body = <StoppedRecording ride={own} />;
  } else if (own && own.state === "finished") {
    title = rideActivityLabel(own);
    body = <FinishedRecording key={own.id} ride={own} onSaved={() => setIsLeaving(true)} />;
  } else {
    body = <StartRecording activities={activities} activeWorkout={activeWorkout} userId={userId} ride={ride} />;
  }

  return (
    <div className="mx-auto max-w-[680px] space-y-4">
      <header className="flex items-start gap-1">
        <Link
          href="/workouts"
          aria-label="Back to Train"
          className="-ms-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition-colors hover:bg-elevated hover:text-ink"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <h2 className="min-w-0 flex-1 break-words pt-1.5 text-title font-semibold text-ink">{title}</h2>
      </header>
      {body}
    </div>
  );
}

function NotSupported({ isNative }: { isNative: boolean }) {
  return (
    <div className="space-y-3">
      <p className={META}>
        {isNative
          ? "This version of the app cannot record. Update the app to record rides, runs and walks."
          : "Live recording needs the Android app."}
      </p>
      {!isNative && (
        <p className={HINT}>A browser stops GPS when the phone locks. You can still add a ride you finished, or import a file from your watch.</p>
      )}
      <Link href="/workouts?sheet=add-cardio" className={buttonClasses({ variant: "secondary", size: "xl", fullWidth: true })}>
        Add cardio
      </Link>
    </div>
  );
}

/** A start that failed, in the rider's terms; blocked location also offers the app settings. */
function startProblem(state: NativeRideState): { message: string; settings: boolean } | null {
  switch (state.error) {
    case "permission":
      return state.permission === "blocked"
        ? { message: "Location is not allowed for FitTracker. Allow precise location in the app settings, then try again.", settings: true }
        : { message: "Recording needs precise location. Tap Start and allow it.", settings: false };
    case "busy":
      return { message: "Another recording is still on this phone. Finish or discard it first.", settings: false };
    case "invalid":
      return { message: "This activity cannot be recorded.", settings: false };
    case "failed":
      return { message: "The recording could not start. Try again.", settings: false };
    case "nogps":
      return { message: "This phone has no GPS, so it cannot record a route.", settings: false };
    default:
      return null;
  }
}

function StartRecording({
  activities,
  activeWorkout,
  userId,
  ride,
}: {
  activities: NativeRideActivity[];
  activeWorkout: { id: string; name: string } | null;
  userId: string | null;
  ride: NativeRideState | null;
}) {
  const [activity, setActivity] = useState<NativeRideActivity | null>(activities[0] ?? null);
  const [isIntroOpen, setIsIntroOpen] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [openWorkout, setOpenWorkout] = useState(activeWorkout);
  const [problem, setProblem] = useState<{ message: string; settings: boolean } | null>(null);
  // Android is asking for location: the answer arrives as an event, as a new state.
  const [isAsking, setIsAsking] = useState(false);
  const [seenRide, setSeenRide] = useState(ride);
  if (ride !== seenRide) {
    setSeenRide(ride);
    if (isAsking && ride && ride.pending !== "permission") {
      setIsAsking(false);
      setProblem(startProblem(ride));
    }
  }

  if (openWorkout) {
    return (
      <div className="space-y-3">
        <p className={META}>Finish or discard your open workout first. Record starts once nothing else is open.</p>
        <Link href={`/workouts/session/${openWorkout.id}`} className={buttonClasses({ size: "xl", fullWidth: true })}>
          Open the workout
        </Link>
      </div>
    );
  }

  if (activities.length === 0 || !activity) {
    return <p className={META}>Rides, runs and walks are switched off for now, so there is nothing to record.</p>;
  }

  const begin = async () => {
    if (!userId || isStarting) return;
    setIsStarting(true);
    setProblem(null);
    try {
      // A workout opened since this page loaded (in another tab, or on another device) comes first.
      try {
        const data = await api<{ session: { id: string; name: string } | null }>("/api/sessions/active");
        if (data.session) {
          setOpenWorkout({ id: data.session.id, name: data.session.name });
          return;
        }
      } catch {
        // Offline: the phone records without a connection, and the workout is saved later.
      }
      const result = startNativeRide(activity, userId);
      if (!result) {
        setProblem({ message: NO_ANSWER, settings: false });
        return;
      }
      publishRide(result);
      if (result.pending === "permission") setIsAsking(true);
      else setProblem(startProblem(result));
    } finally {
      setIsStarting(false);
    }
  };

  const start = () => {
    if (!isRideIntroRead()) setIsIntroOpen(true);
    else void begin();
  };

  if (isIntroOpen) {
    return (
      <section aria-labelledby="ride-intro-title" className="space-y-4">
        <h3 id="ride-intro-title" className="text-section font-semibold text-ink">
          {RIDE_INTRO.title}
        </h3>
        <div className="space-y-3">
          {RIDE_INTRO.paragraphs.map((paragraph) => (
            <p key={paragraph} className="text-sm leading-6 text-ink-2">
              {paragraph}
            </p>
          ))}
        </div>
        <div className="space-y-2">
          <Button
            size="xl"
            fullWidth
            onClick={() => {
              markRideIntroRead();
              setIsIntroOpen(false);
              void begin();
            }}
          >
            {RIDE_INTRO.continueLabel}
          </Button>
          <Button variant="ghost" size="xl" fullWidth onClick={() => setIsIntroOpen(false)}>
            {RIDE_INTRO.notNowLabel}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <p id="ride-activity-label" className="mb-1.5 text-[13px] font-medium text-ink-2">
          Activity
        </p>
        <ul
          role="radiogroup"
          aria-labelledby="ride-activity-label"
          className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface"
        >
          {activities.map((key) => {
            const selected = key === activity;
            return (
              <li key={key}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isStarting || isAsking}
                  onClick={() => setActivity(key)}
                  className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-start transition-colors hover:bg-elevated/60 cursor-pointer disabled:cursor-default"
                >
                  <span className={cn(ROW_LABEL, "min-w-0 flex-1 truncate")}>{activityOf(key)?.label ?? key}</span>
                  {selected && <Check className="h-4 w-4 shrink-0 text-ink" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <Button size="xl" fullWidth isLoading={isStarting} disabled={isAsking || !userId} onClick={start}>
        Start
      </Button>

      {isAsking && (
        <p role="status" className={META}>
          Allow location in Android&apos;s question to start recording.
        </p>
      )}
      {problem && (
        <div role="alert" className="space-y-2 rounded-control border border-line bg-surface px-3 py-2.5">
          <p className="text-sm text-danger">{problem.message}</p>
          {problem.settings && (
            <button type="button" onClick={openNativeAppSettings} className={cn(QUIET_ACTION, "-ms-1")}>
              Open app settings
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Rows({ children }: { children: React.ReactNode }) {
  return <dl className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">{children}</dl>;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={METRIC_ROW}>
      <dt className={cn(ROW_LABEL, "truncate")}>{label}</dt>
      <dd className="shrink-0">{value}</dd>
    </div>
  );
}

/** Moving time and distance as the phone counts them while it records. */
function LiveTotals({ ride }: { ride: NativeRideState }) {
  const speed = rideAverageKmh(ride);
  return (
    <>
      <div className="rounded-card border border-line bg-surface px-4 py-3.5">
        <p className={HINT}>Moving time</p>
        <p className={cn(HERO_NUMBER, "mt-0.5 text-ink")}>{formatDuration(ride.movingSec)}</p>
      </div>
      <Rows>
        <Row label="Distance" value={<PlainValue value={formatRideKm(ride.distanceM)} unit="km" />} />
        {speed !== null && <Row label="Average speed" value={<PlainValue value={speed.toFixed(1)} unit="km/h" />} />}
      </Rows>
    </>
  );
}

function StatusLine({ ride }: { ride: NativeRideState }) {
  const live = ride.state === "recording" && ride.gps === "ok" && !ride.autoPaused;
  return (
    <p role="status" className={cn(META, "flex items-center gap-2")}>
      <span className={cn("h-[7px] w-[7px] shrink-0 rounded-full", live ? "bg-accent animate-live" : "bg-ink-3")} aria-hidden="true" />
      {rideStatusLabel(ride)}
    </p>
  );
}

/** Discard, behind the one confirmation: the recording leaves the phone. */
function DiscardAction({ disabled, onDiscarded }: { disabled?: boolean; onDiscarded?: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <div className="flex justify-center">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setError(null);
            setIsOpen(true);
          }}
          className={QUIET_ACTION}
        >
          Discard
        </button>
      </div>
      <ConfirmDialog
        isOpen={isOpen}
        onCancel={() => setIsOpen(false)}
        onConfirm={() => {
          const result = discardNativeRide();
          if (!result || result.state !== "idle") {
            setError(NO_ANSWER);
            return;
          }
          clearPendingRecording();
          setIsOpen(false);
          onDiscarded?.();
          publishRide(result);
        }}
        title="Discard this recording?"
        message="The route and its totals are deleted from this phone. This cannot be undone."
        confirmLabel="Discard"
        destructive
        error={error}
      />
    </>
  );
}

function BatteryHint({ lead }: { lead: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <p className={HINT}>
        {lead}{" "}
        <button type="button" onClick={() => setIsOpen(true)} className="font-medium text-ink-2 underline underline-offset-2 cursor-pointer">
          Check the battery settings
        </button>
      </p>
      <BatterySheet isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}

/**
 * Pause, Resume and Finish on the phone's recording. A resume without location asks Android first, as a
 * start does: the answer arrives as an event, as a new state, and a refusal shows here.
 */
function useRecordingActions(ride: NativeRideState) {
  const [problem, setProblem] = useState<RideProblem | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [seenRide, setSeenRide] = useState(ride);
  if (ride !== seenRide) {
    setSeenRide(ride);
    if (isAsking && ride.pending !== "permission") {
      setIsAsking(false);
      setProblem(ride.error ? resumeProblem(ride) : null);
    }
  }

  const act = (call: () => NativeRideState | null, failed: (state: NativeRideState) => RideProblem) => {
    const result = call();
    if (!result) {
      setProblem({ message: NO_ANSWER, settings: false });
      return;
    }
    publishRide(result);
    setIsAsking(result.pending === "permission");
    setProblem(result.error ? failed(result) : null);
  };

  return {
    problem,
    isAsking,
    pause: () => act(pauseNativeRide, () => ({ message: "The recording could not pause. Try again.", settings: false })),
    resume: () => act(resumeNativeRide, resumeProblem),
    finish: () => act(finishNativeRide, () => ({ message: "The recording could not finish. Try again.", settings: false })),
  };
}

function ResumeAsking() {
  return (
    <p role="status" className={META}>
      Allow location in Android&apos;s question to resume recording.
    </p>
  );
}

function LiveRecording({ ride }: { ride: NativeRideState }) {
  const { problem, isAsking, pause, resume, finish } = useRecordingActions(ride);
  const isPaused = ride.state === "paused";

  return (
    <div className="space-y-4">
      <StatusLine ride={ride} />
      <LiveTotals ride={ride} />
      {ride.state === "recording" && ride.gps === "off" && (
        <p className={META}>Turn on location in the phone&apos;s quick settings to keep recording.</p>
      )}
      {ride.state === "recording" && ride.gps === "searching" && (
        <p className={META}>Looking for GPS. Outdoors, with a clear view of the sky, it takes a few seconds.</p>
      )}

      <div className="space-y-2">
        {isPaused ? (
          ride.canResume ? (
            <>
              <Button size="xl" fullWidth disabled={isAsking} onClick={resume}>
                Resume
              </Button>
              <Button variant="secondary" size="xl" fullWidth onClick={finish}>
                Finish
              </Button>
            </>
          ) : (
            <Button size="xl" fullWidth onClick={finish}>
              Finish
            </Button>
          )
        ) : (
          <>
            <Button size="xl" fullWidth onClick={pause}>
              Pause
            </Button>
            <Button variant="secondary" size="xl" fullWidth onClick={finish}>
              Finish
            </Button>
          </>
        )}
      </div>
      {isAsking && <ResumeAsking />}
      {problem && <Problem problem={problem} />}
      <DiscardAction />
      <BatteryHint lead="Does recording stop when the screen is off?" />
    </div>
  );
}

function resumeProblem(state: NativeRideState): RideProblem {
  if (state.error === "permission") {
    return state.permission === "blocked"
      ? { message: "Location is not allowed for FitTracker. Allow precise location in the app settings to resume.", settings: true }
      : { message: "Resuming needs precise location. Tap Resume and allow it.", settings: false };
  }
  return { message: "This recording cannot be resumed any more. Finish it to save it.", settings: false };
}

function Problem({ problem }: { problem: RideProblem }) {
  return (
    <div role="alert" className="space-y-2 rounded-control border border-line bg-surface px-3 py-2.5">
      <p className="text-sm text-danger">{problem.message}</p>
      {problem.settings && (
        <button type="button" onClick={openNativeAppSettings} className={cn(QUIET_ACTION, "-ms-1")}>
          Open app settings
        </button>
      )}
    </div>
  );
}

/** The recording stopped before it was finished (Android closed the app, or storage failed): what was recorded is kept. */
function StoppedRecording({ ride }: { ride: NativeRideState }) {
  const { problem, isAsking, resume, finish } = useRecordingActions(ride);

  return (
    <div className="space-y-4">
      <StatusLine ride={ride} />
      <p className={META}>
        The recording stopped before you finished it, usually because Android closed FitTracker. Everything recorded until then is kept.
      </p>
      <LiveTotals ride={ride} />
      <div className="space-y-2">
        {ride.canResume ? (
          <>
            <Button size="xl" fullWidth disabled={isAsking} onClick={resume}>
              Resume
            </Button>
            <Button variant="secondary" size="xl" fullWidth onClick={finish}>
              Finish
            </Button>
          </>
        ) : (
          <Button size="xl" fullWidth onClick={finish}>
            Finish
          </Button>
        )}
      </div>
      {isAsking && <ResumeAsking />}
      {problem && <Problem problem={problem} />}
      <DiscardAction />
      <BatteryHint lead="Some phones stop apps in the background to save battery." />
    </div>
  );
}

type Reading =
  | { status: "reading" }
  | { status: "ready"; track: ReducedTrack }
  | { status: "problem"; message: string }
  | { status: "unreadable" };

/** "Mon, Dec 1 · 7:05 AM" in the user's time zone. */
function startLabel(instant: Date, timezone: string): string {
  return `${formatDateString(localDateString(instant, timezone), { weekday: "short", month: "short", day: "numeric" })} · ${formatTimeInZone(instant, timezone)}`;
}

/**
 * A finished recording: read from the phone, reduced here with the watch-file
 * code, and saved with the recording's id, so a second send makes no second
 * workout. Offline, it stays on the phone and is sent when the app next opens
 * online (RideSync).
 */
function FinishedRecording({ ride, onSaved }: { ride: NativeRideState; onSaved: () => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const { timezone } = useUser();
  const [reading, setReading] = useState<Reading>({ status: "reading" });
  const [attempt, setAttempt] = useState(0);
  const [pending] = useState(() => {
    const marked = readPendingRecording();
    return marked && marked.id === ride.id ? marked : null;
  });
  const [effort, setEffort] = useState<number | null>(pending?.effort ?? null);
  const [isWaiting, setIsWaiting] = useState(Boolean(pending));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const read = async () => {
      const recording = readNativeRideTrack();
      if (!recording || recording.id !== ride.id) {
        if (!cancelled) setReading({ status: "unreadable" });
        return;
      }
      try {
        const reduced = await reduceRecording(recording);
        if (cancelled) return;
        setReading(reduced.track ? { status: "ready", track: reduced.track } : { status: "problem", message: reduced.problem });
      } catch {
        if (!cancelled) setReading({ status: "unreadable" });
      }
    };
    void read();
    return () => {
      cancelled = true;
    };
  }, [ride.id, attempt]);

  const activity: NativeRideActivity = ride.activity ?? "ride_outdoor";

  const save = async () => {
    if (reading.status !== "ready" || isSaving || !ride.id || !ride.owner) return;
    setIsSaving(true);
    setError(null);
    try {
      const session = await saveRecording({ id: ride.id, activity, effort, track: reading.track });
      clearPendingRecording();
      markDashboardStale();
      toast(`${rideActivityLabel(ride)} saved`, "success");
      onSaved();
      router.push(`/workouts/history/${session.id}`);
      // Saved: the phone's copy is no longer needed.
      publishRide(discardNativeRide());
    } catch (err) {
      if (err instanceof ApiError && err.offline) {
        markPendingRecording({ id: ride.id, activity, effort, owner: ride.owner });
        setIsWaiting(true);
      } else {
        setError(errorMessage(err, "The recording could not be saved. Try again."));
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (reading.status === "reading") {
    return (
      <div className="space-y-4">
        <StatusLine ride={ride} />
        <p className={META}>Reading the recording…</p>
      </div>
    );
  }

  if (reading.status === "unreadable" || reading.status === "problem") {
    return (
      <div className="space-y-4">
        <StatusLine ride={ride} />
        <p className={META}>
          {reading.status === "problem" ? reading.message : "The recording could not be read from the app."}
        </p>
        {reading.status === "unreadable" && (
          <Button size="xl" fullWidth onClick={() => {
            setReading({ status: "reading" });
            setAttempt((value) => value + 1);
          }}>
            Try again
          </Button>
        )}
        <DiscardAction />
      </div>
    );
  }

  const { totals } = reading.track;
  return (
    <div className="space-y-4">
      <StatusLine ride={ride} />
      <Rows>
        <Row label="Started" value={<span className="text-sm text-ink">{startLabel(new Date(reading.track.grid.startMs), timezone)}</span>} />
        <Row label="Time" value={<PlainValue value={formatDurationShort(totals.durationSec)} />} />
        {totals.movingSec > 0 && Math.abs(totals.durationSec - totals.movingSec) >= 60 && (
          <Row label="Moving time" value={<PlainValue value={formatDurationShort(totals.movingSec)} />} />
        )}
        {totals.distanceM > 0 && <Row label="Distance" value={<PlainValue value={formatRideKm(totals.distanceM)} unit="km" />} />}
        {totals.avgSpeedKmh !== null && <Row label="Average speed" value={<PlainValue value={totals.avgSpeedKmh.toFixed(1)} unit="km/h" />} />}
        {totals.maxSpeedKmh !== null && <Row label="Top speed" value={<PlainValue value={totals.maxSpeedKmh.toFixed(1)} unit="km/h" />} />}
        {totals.elevationGainM !== null && (
          <Row label="Climb" value={<PlainValue value={totals.elevationGainM.toLocaleString("en-US")} unit="m" />} />
        )}
      </Rows>

      <EffortPicker
        value={effort}
        onChange={(value) => {
          setEffort(value);
          // A choice made after an offline save travels with it.
          if (isWaiting && ride.id && ride.owner) markPendingRecording({ id: ride.id, activity, effort: value, owner: ride.owner });
        }}
        disabled={isSaving}
      />

      <Button size="xl" fullWidth isLoading={isSaving} onClick={() => void save()}>
        {isWaiting ? "Send now" : "Save"}
      </Button>
      {isWaiting && !error && (
        <p role="status" className={META}>
          No connection. The recording stays on this phone and is saved when the app next opens online.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-control border border-line bg-surface px-3 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
      <DiscardAction disabled={isSaving} />
    </div>
  );
}

export default RecordScreen;
