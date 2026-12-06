"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, ListPlus, Pencil, Repeat, Trash2, Trophy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Sheet } from "@/components/ui/Sheet";
import { META, METRIC_ROW, NUMBER, PlainValue, ROW_LABEL } from "@/components/ui/Metric";
import { useToast } from "@/components/ui/Toast";
import { ExerciseDetailSheet } from "@/components/workout/ExerciseDetailSheet";
import { AddHeartRateSheet } from "@/components/workout/cardio/AddHeartRateSheet";
import { EffortPicker } from "@/components/workout/cardio/EffortPicker";
import { useStartWorkout } from "@/components/workout/useStartWorkout";
import { useUser } from "@/context/UserContext";
import { api, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { fromKg } from "@/lib/fitness/units";
import { formatDateString, formatTimeInZone } from "@/lib/time";
import { formatDurationShort } from "@/lib/workouts/calc";
import { PR_KIND_LABELS, describeSet, formatSpeed, isCardioOnly, pluralize, setOrdinals, shownDurationSec } from "@/lib/workouts/format";
import { cardioReadings, cardioSpeedSums } from "@/lib/workouts/totals";
import { effortWord } from "@/lib/training/effort";
import { SET_TYPE_LABELS } from "@/lib/workouts/taxonomy";
import { cn } from "@/lib/utils";
import type { TrackDTO } from "@/lib/tracks/types";
import type { RoutineDTO, SessionDTO } from "@/lib/workouts/types";

// The route and the charts load only for a workout that has a track.
const TrackView = dynamic(() => import("@/components/workout/cardio/TrackView"));

interface SessionDetailProps {
  session: SessionDTO;
  /** The workout currently open, if any (repeating this one asks first). */
  active: { id: string; name: string } | null;
  /** The recorded route and series of an imported or GPS workout (read on the server for its owner only). */
  track?: TrackDTO | null;
}

/** One finished workout: what was done, with repeat, edit, save as routine and delete. */
export function SessionDetail({ session, active, track = null }: SessionDetailProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { weightUnit, timezone } = useUser();
  const starter = useStartWorkout(active);
  const [detailExerciseId, setDetailExerciseId] = useState<string | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isSavingRoutine, setIsSavingRoutine] = useState(false);
  const [isEffortOpen, setIsEffortOpen] = useState(false);
  const [effortDraft, setEffortDraft] = useState<number | null>(null);
  const [effortError, setEffortError] = useState<string | null>(null);
  const [isSavingEffort, setIsSavingEffort] = useState(false);
  const [isHeartRateOpen, setIsHeartRateOpen] = useState(false);

  // A session with cardio shows distance, speed, effort, heart rate and load; a gym workout is unchanged.
  const hasCardio = session.exercises.some((exercise) => exercise.trackingType === "cardio");
  const cardioOnly = hasCardio && isCardioOnly(session.exercises.map((exercise) => exercise.trackingType));
  const distanceM = session.totals.distanceM ?? 0;
  const pace = cardioSpeedSums(session.exercises);
  const speed = formatSpeed(pace.distanceM, pace.cardioSec);
  const readings = hasCardio ? cardioReadings(session.exercises) : null;
  const shownSec = shownDurationSec(session.durationSec, session.totals.cardioSec);
  // A recording's moving time, when stops make it differ from the time shown.
  const movingSec =
    track && track.totals.movingSec > 0 && Math.abs((shownSec ?? 0) - track.totals.movingSec) >= 60 ? track.totals.movingSec : null;

  const saveEffort = async () => {
    setIsSavingEffort(true);
    setEffortError(null);
    try {
      await api(`/api/sessions/${session.id}`, { method: "PATCH", body: { version: session.version, effort: effortDraft } });
      markDashboardStale();
      setIsEffortOpen(false);
      router.refresh();
    } catch (err) {
      setEffortError(errorMessage(err, "The effort could not be saved."));
    } finally {
      setIsSavingEffort(false);
    }
  };

  const deleteWorkout = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await api(`/api/sessions/${session.id}`, { method: "DELETE" });
      markDashboardStale();
      toast("Workout deleted", "success");
      router.push("/workouts/history");
      router.refresh();
    } catch (err) {
      setDeleteError(errorMessage(err));
      setIsDeleting(false);
    }
  };

  const saveAsRoutine = async () => {
    if (isSavingRoutine) return;
    setIsSavingRoutine(true);
    try {
      const data = await api<{ routine: RoutineDTO }>("/api/routines", {
        method: "POST",
        body: { name: session.name.slice(0, 80) || "Routine", fromSessionId: session.id },
      });
      toast("Saved as a routine", "success");
      router.push(`/workouts/routines/${data.routine.id}`);
    } catch (err) {
      toast(errorMessage(err), "error");
      setIsSavingRoutine(false);
    }
  };

  return (
    <div className="mx-auto max-w-[680px] space-y-4">
      <header className="flex items-start gap-1">
        <Link
          href="/workouts/history"
          aria-label="Back to history"
          className="-ms-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition-colors hover:bg-elevated hover:text-ink"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1 pt-1.5">
          <h2 className="break-words text-title font-semibold text-ink">{session.name}</h2>
          <p className={cn(META, "mt-0.5")}>
            {formatDateString(session.localDate, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} ·{" "}
            {formatTimeInZone(session.startedAt, timezone)}
          </p>
        </div>
      </header>

      <dl className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        <Stat label="Time" value={<PlainValue value={formatDurationShort(shownSec)} />} />
        {movingSec !== null && <Stat label="Moving time" value={<PlainValue value={formatDurationShort(movingSec)} />} />}
        {distanceM > 0 && (
          <Stat label="Distance" value={<PlainValue value={(distanceM / 1000).toFixed(distanceM < 10_000 ? 2 : 1)} unit="km" />} />
        )}
        {speed && <Stat label="Average speed" value={<PlainValue value={speed.value} unit={speed.unit} />} />}
        {track?.totals.maxSpeedKmh != null && (
          <Stat label="Top speed" value={<PlainValue value={track.totals.maxSpeedKmh.toFixed(1)} unit="km/h" />} />
        )}
        {!cardioOnly && <Stat label="Sets" value={<PlainValue value={session.totals.completedSets} />} />}
        {(!hasCardio || session.totals.volumeKg > 0) && (
          <Stat
            label="Volume"
            value={
              <PlainValue
                value={Math.round(fromKg(session.totals.volumeKg || 0, weightUnit, 0)).toLocaleString("en-US")}
                unit={weightUnit}
              />
            }
          />
        )}
        {hasCardio && (
          <div className={METRIC_ROW}>
            <dt className={cn(ROW_LABEL, "truncate")}>Effort</dt>
            <dd className="shrink-0">
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setEffortDraft(session.effort ?? null);
                  setEffortError(null);
                  setIsEffortOpen(true);
                }}
                className="-me-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm text-ink-2 transition-colors hover:text-ink cursor-pointer"
              >
                {session.effort != null ? (
                  <>
                    <span className={cn(NUMBER, "text-section font-medium text-ink")}>{session.effort}</span>
                    {effortWord(session.effort)}
                  </>
                ) : (
                  "Add"
                )}
                <ChevronRight className="h-4 w-4 text-ink-3" aria-hidden="true" />
              </button>
            </dd>
          </div>
        )}
        {readings?.avgHr != null && <Stat label="Average heart rate" value={<PlainValue value={readings.avgHr} unit="bpm" />} />}
        {readings?.maxHr != null && <Stat label="Maximum heart rate" value={<PlainValue value={readings.maxHr} unit="bpm" />} />}
        {readings?.elevationGainM != null && (
          <Stat label="Climb" value={<PlainValue value={readings.elevationGainM.toLocaleString("en-US")} unit="m" />} />
        )}
        {readings?.avgPowerW != null && <Stat label="Average power" value={<PlainValue value={readings.avgPowerW} unit="W" />} />}
        {hasCardio && session.totals.load != null && (
          <Stat label="Load" value={<PlainValue value={session.totals.load.toLocaleString("en-US")} />} />
        )}
        <Stat label="Active calories" value={<PlainValue value={session.totals.calories.toLocaleString("en-US")} unit="kcal" />} />
      </dl>

      {track && <TrackView track={track} />}

      {track && !track.series.hr && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setIsHeartRateOpen(true)}
          className="flex min-h-16 w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-2.5 text-start transition-colors hover:bg-elevated/60 active:bg-elevated cursor-pointer"
        >
          <span className="min-w-0 flex-1">
            <span className={cn(ROW_LABEL, "block")}>Add heart rate from a file</span>
            <span className={cn(META, "mt-0.5 block")}>From the watch you wore on this workout</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
        </button>
      )}

      {session.totals.prCount > 0 && (
        <p className="flex items-center gap-2 rounded-control border border-line bg-surface px-4 py-2.5 text-[13px] leading-[18px] font-medium text-warn">
          <Trophy className="h-4 w-4 shrink-0" aria-hidden="true" />
          {pluralize(session.totals.prCount, "personal record")} in this workout
        </p>
      )}

      {session.notes && (
        <p className="whitespace-pre-wrap rounded-control border border-line bg-surface px-4 py-2.5 text-sm leading-5 text-ink-2">
          {session.notes}
        </p>
      )}

      <section aria-label="Exercises" className="space-y-3">
        {session.exercises.map((exercise, index) => {
          const ordinals = setOrdinals(exercise.sets);
          return (
            <article key={exercise.id} className="overflow-hidden rounded-card border border-line bg-surface">
              <button
                type="button"
                onClick={() => setDetailExerciseId(exercise.exerciseId)}
                aria-haspopup="dialog"
                className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-start transition-colors hover:bg-elevated/60 cursor-pointer"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-section font-semibold text-ink">
                    <span className="tabular-nums text-ink-3">{index + 1}. </span>
                    {exercise.name}
                  </span>
                  <span className={cn(META, "mt-0.5 block capitalize")}>{exercise.primaryMuscle}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
              </button>
              {exercise.notes && <p className={cn(META, "px-4 pb-2")}>{exercise.notes}</p>}
              <ol className="divide-y divide-line border-t border-line">
                {exercise.sets.map((set, setIndex) => {
                  const ordinal = ordinals[setIndex];
                  const label = SET_TYPE_LABELS[set.type];
                  return (
                    <li key={set.id} className="flex min-h-13 items-center gap-3 px-4 py-2">
                      <span
                        className={cn(
                          "grid h-7 w-7 shrink-0 place-items-center rounded-chip border border-line bg-elevated text-[13px] font-semibold tabular-nums",
                          set.type === "working" ? "text-ink-2" : "text-ink-3"
                        )}
                        title={label.label}
                      >
                        {set.type === "working" ? ordinal : label.short}
                        <span className="sr-only"> {label.label}</span>
                      </span>
                      <span className={cn(NUMBER, "shrink-0 whitespace-nowrap text-section font-medium text-ink")}>{describeSet(set, exercise.unit)}</span>
                      {set.rpe != null && (
                        <span className={cn(META, "shrink-0 whitespace-nowrap")}>
                          {exercise.trackingType === "cardio" ? "Effort" : "RPE"} <span className={NUMBER}>{set.rpe}</span>
                        </span>
                      )}
                      {set.prKinds.length > 0 && (
                        <span className="ms-auto flex min-w-0 items-center gap-1 text-[13px] leading-[18px] font-medium text-warn">
                          <Trophy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{set.prKinds.map((kind) => PR_KIND_LABELS[kind]).join(", ")}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </article>
          );
        })}
      </section>

      <section aria-label="Actions" className="grid grid-cols-2 gap-2">
        <Button
          className="col-span-2"
          size="xl"
          startContent={<Repeat className="h-4 w-4" />}
          isLoading={starter.busyKey === "repeat" || starter.isNavigating}
          disabled={starter.isBusy}
          onClick={() => void starter.start({ repeatSessionId: session.id }, "repeat")}
        >
          Do again
        </Button>
        <Link href={`/workouts/session/${session.id}`} className={buttonClasses({ variant: "secondary", size: "xl", className: "text-section" })}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
          Edit
        </Link>
        <Button
          variant="secondary"
          size="xl"
          className="text-section"
          startContent={<ListPlus className="h-4 w-4" />}
          isLoading={isSavingRoutine}
          onClick={() => void saveAsRoutine()}
        >
          Save as routine
        </Button>
        <Button
          variant="ghost"
          size="comfy"
          className="col-span-2 text-danger hover:text-danger"
          startContent={<Trash2 className="h-4 w-4" />}
          onClick={() => {
            setDeleteError(null);
            setIsDeleteOpen(true);
          }}
        >
          Delete workout
        </Button>
      </section>

      <ExerciseDetailSheet exerciseId={detailExerciseId} onClose={() => setDetailExerciseId(null)} />

      {track && !track.series.hr && (
        <AddHeartRateSheet isOpen={isHeartRateOpen} onClose={() => setIsHeartRateOpen(false)} sessionId={session.id} grid={track.grid} />
      )}

      {hasCardio && (
        <Sheet
          isOpen={isEffortOpen}
          onClose={() => {
            if (!isSavingEffort) setIsEffortOpen(false);
          }}
          title="Effort"
          description="How hard was it? Minutes times effort is the session's load."
          size="sm"
          footer={
            <Button size="xl" fullWidth isLoading={isSavingEffort} onClick={() => void saveEffort()}>
              Save
            </Button>
          }
        >
          <EffortPicker label="Effort" value={effortDraft} onChange={setEffortDraft} disabled={isSavingEffort} />
          {effortError && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {effortError}
            </p>
          )}
        </Sheet>
      )}

      <ConfirmDialog
        isOpen={isDeleteOpen}
        onCancel={() => setIsDeleteOpen(false)}
        onConfirm={deleteWorkout}
        title="Delete this workout?"
        message="It is removed from your history. Your personal records and that day's burned calories are recalculated without it. This cannot be undone."
        confirmLabel="Delete workout"
        destructive
        isWorking={isDeleting}
        error={deleteError}
      />

      {starter.dialog}
    </div>
  );
}

/** One total of the workout: label left, value right. */
function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={METRIC_ROW}>
      <dt className={cn(ROW_LABEL, "truncate")}>{label}</dt>
      <dd className="shrink-0">{value}</dd>
    </div>
  );
}

export default SessionDetail;
