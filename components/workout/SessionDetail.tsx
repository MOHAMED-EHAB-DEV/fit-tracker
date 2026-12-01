"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, ListPlus, Pencil, Repeat, Trash2, Trophy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { META, METRIC_ROW, NUMBER, PlainValue, ROW_LABEL } from "@/components/ui/Metric";
import { useToast } from "@/components/ui/Toast";
import { ExerciseDetailSheet } from "@/components/workout/ExerciseDetailSheet";
import { useStartWorkout } from "@/components/workout/useStartWorkout";
import { useUser } from "@/context/UserContext";
import { api, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { fromKg } from "@/lib/fitness/units";
import { formatDateString, formatTimeInZone } from "@/lib/time";
import { formatDurationShort } from "@/lib/workouts/calc";
import { PR_KIND_LABELS, describeSet, pluralize, setOrdinals } from "@/lib/workouts/format";
import { SET_TYPE_LABELS } from "@/lib/workouts/taxonomy";
import { cn } from "@/lib/utils";
import type { RoutineDTO, SessionDTO } from "@/lib/workouts/types";

interface SessionDetailProps {
  session: SessionDTO;
  /** The workout currently open, if any (repeating this one asks first). */
  active: { id: string; name: string } | null;
}

/** One finished workout: what was done, with repeat, edit, save as routine and delete. */
export function SessionDetail({ session, active }: SessionDetailProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { weightUnit, timezone } = useUser();
  const starter = useStartWorkout(active);
  const [detailExerciseId, setDetailExerciseId] = useState<string | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isSavingRoutine, setIsSavingRoutine] = useState(false);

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
        <Stat label="Time" value={<PlainValue value={formatDurationShort(session.durationSec)} />} />
        <Stat label="Sets" value={<PlainValue value={session.totals.completedSets} />} />
        <Stat
          label="Volume"
          value={
            <PlainValue
              value={Math.round(fromKg(session.totals.volumeKg || 0, weightUnit, 0)).toLocaleString("en-US")}
              unit={weightUnit}
            />
          }
        />
        <Stat label="Active calories" value={<PlainValue value={session.totals.calories.toLocaleString("en-US")} unit="kcal" />} />
      </dl>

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
                          RPE <span className={NUMBER}>{set.rpe}</span>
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
