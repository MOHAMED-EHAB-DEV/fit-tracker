"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Copy, MoreHorizontal, Pencil, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { META, ROW_LABEL } from "@/components/ui/Metric";
import { MenuItem, MenuSeparator, Popover } from "@/components/ui/Popover";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { Surface } from "@/components/ui/Surface";
import { useToast } from "@/components/ui/Toast";
import { announceActiveSessionChange } from "@/components/workout/ActiveSessionBar";
import { AddCardioSheet } from "@/components/workout/cardio/AddCardioSheet";
import { ImportFileSheet } from "@/components/workout/cardio/ImportFileSheet";
import { CoachWeekSheet } from "@/components/workout/CoachWeekSheet";
import { StartWorkoutSheet } from "@/components/workout/StartWorkoutSheet";
import { TrainNav } from "@/components/workout/TrainNav";
import { useStartWorkout, type StartInput } from "@/components/workout/useStartWorkout";
import { useUser } from "@/context/UserContext";
import { useElapsed } from "@/hooks/useElapsed";
import { useUndoableDelete } from "@/hooks/useUndoableDelete";
import { useSheetParam } from "@/hooks/useSheetParam";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { formatVolume } from "@/lib/fitness/units";
import { formatDateString, type WeekdayKey } from "@/lib/time";
import { formatDuration } from "@/lib/workouts/calc";
import { pluralize, relativeInstantLabel, sessionSummaryParts, toDateTimeLocalValue } from "@/lib/workouts/format";
import { routineTag } from "@/lib/workouts/routine-tag";
import { clearDraft, pruneDrafts } from "@/lib/workouts/session-state";
import { doneSessionKind, MAX_SESSIONS_PER_DAY, todayPlanState } from "@/lib/workouts/week-plan";
import type { WeekHint } from "@/lib/training/rules";
import { cn } from "@/lib/utils";
import type { ActivityKey } from "@/lib/workouts/activities";
import type { RoutineDTO, RoutineSummaryDTO, SessionSummaryDTO, WeeklyScheduleDayDTO } from "@/lib/workouts/types";

export interface TemplateSummary {
  id: string;
  name: string;
  description: string;
  exerciseCount: number;
}

interface TrainHubProps {
  active: SessionSummaryDTO | null;
  routines: RoutineSummaryDTO[];
  /** Seven days, in the user's week order. */
  schedule: WeeklyScheduleDayDTO[];
  /** The week's hints ("Usually better: ..."), worked out with the schedule. */
  hints: WeekHint[];
  /** Calendar dates of this week, in the same order as `schedule`. */
  weekDates: string[];
  today: string;
  todayKey: WeekdayKey;
  /** Workouts finished this week. */
  weekSessions: SessionSummaryDTO[];
  templates: TemplateSummary[];
  /** Cardio activities that can be logged (an activity an admin archived is left out). */
  cardioActivities: ActivityKey[];
}

const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  sunday: "Sunday",
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
};

export { routineTag } from "@/lib/workouts/routine-tag";

/** A quiet text action (no box): "Start a different workout", "Empty workout". */
const QUIET =
  "inline-flex min-h-11 items-center justify-center gap-1 px-1 text-sm font-medium text-ink-2 transition-colors hover:text-ink disabled:opacity-50 cursor-pointer";

/** The Train tab: today's workout, the week plan, routines. */
export function TrainHub({
  active,
  routines,
  schedule,
  hints,
  weekDates,
  today,
  todayKey,
  weekSessions,
  templates,
  cardioActivities,
}: TrainHubProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { weightUnit, timezone } = useUser();
  const [isNavigating, startNavigation] = useTransition();
  const [, startRefresh] = useTransition();
  const starter = useStartWorkout(active);

  const [busy, setBusy] = useState<string | null>(null);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [editingDay, setEditingDay] = useState<WeekdayKey | null>(null);
  // The day sheet: "one" saves the tapped routine at once (as always); "two" chooses up to two, saved with Save.
  const [dayMode, setDayMode] = useState<"one" | "two">("one");
  // The routines chosen in the "two" mode, in order.
  const [dayDraft, setDayDraft] = useState<string[]>([]);
  // Only the newest save's answer (or failure) updates the week shown.
  const daySaveCount = useRef(0);
  const [plan, setPlan] = useState<{ source: WeeklyScheduleDayDTO[]; days: WeeklyScheduleDayDTO[]; hints: WeekHint[] }>({
    source: schedule,
    days: schedule,
    hints,
  });
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [isPastOpen, setIsPastOpen] = useState(false);
  const [pastStart, setPastStart] = useState("");
  const [pastRoutineId, setPastRoutineId] = useState("");
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isCardioOpen, setIsCardioOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isCoachWeekOpen, setIsCoachWeekOpen] = useState(false);

  // Fresh server data replaces the optimistic copy of the week plan.
  if (plan.source !== schedule) setPlan({ source: schedule, days: schedule, hints });

  const isBusy = busy !== null || isNavigating || starter.isBusy;
  const startKey = starter.busyKey;
  const start = (input: StartInput, key: string) => void starter.start(input, key);
  const refresh = () => startRefresh(() => router.refresh());

  // Deleting a routine is instant with Undo; the server archives it when the undo window ends.
  const routineDelete = useUndoableDelete<RoutineSummaryDTO>({
    getId: (routine) => routine.id,
    commit: async (routine) => {
      await api(`/api/routines/${routine.id}`, { method: "DELETE", keepalive: true });
      markDashboardStale();
      refresh();
    },
    message: (routine) => `"${routine.name}" deleted`,
    onError: (_routine, error) => toast(errorMessage(error, "The routine could not be deleted."), "error"),
  });

  const visibleRoutines = routines.filter((routine) => !routineDelete.isHidden(routine.id));
  // A deleted routine also leaves the week plan (a day keeps its other routine).
  const days = plan.days.map((day) => {
    const kept = day.routines.filter((item) => !routineDelete.isHidden(item.id));
    if (kept.length === day.routines.length) return day;
    return { ...day, routines: kept, routineId: kept[0]?.id ?? null, routineName: kept[0]?.name ?? null };
  });

  // Drafts of workouts that are no longer running are removed from this device.
  useEffect(() => {
    pruneDrafts(active?.id ?? null);
  }, [active?.id]);

  const todayPlan = days.find((day) => day.dayOfWeek === todayKey);
  const plannedToday = (todayPlan?.routines ?? []).flatMap((item) => {
    const routine = visibleRoutines.find((candidate) => candidate.id === item.id);
    return routine ? [{ ...routine, kind: item.kind }] : [];
  });
  // Newest first (the week comes oldest first).
  const doneToday = weekSessions.filter((session) => session.localDate === today).reverse();
  const doneDates = new Set(weekSessions.map((session) => session.localDate));
  // The first planned session not done yet (by routine, else by kind), and the other one still to do.
  const todayState = todayPlanState(
    plannedToday,
    doneToday.map((session) => ({ routineId: session.routineId, kind: doneSessionKind(session) }))
  );
  const todayRoutine = todayState.next;
  const doneRoutineIds = new Set(doneToday.map((session) => session.routineId));
  const pickerPlannedIds = [
    ...plannedToday.filter((routine) => !doneRoutineIds.has(routine.id)),
    ...plannedToday.filter((routine) => doneRoutineIds.has(routine.id)),
  ].map((routine) => routine.id);

  const discardSession = async (sessionId: string): Promise<boolean> => {
    setBusy("discard");
    setDialogError(null);
    try {
      await api(`/api/sessions/${sessionId}`, { method: "DELETE" });
      clearDraft(sessionId);
      markDashboardStale();
      announceActiveSessionChange();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        announceActiveSessionChange();
        return true;
      }
      setDialogError(errorMessage(err));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const createRoutine = async (body: { name: string; templateId?: string }, key: string) => {
    if (isBusy) return;
    setBusy(key);
    setDialogError(null);
    try {
      const data = await api<{ routine: RoutineDTO; skipped: string[] }>("/api/routines", { method: "POST", body });
      if (data.skipped.length > 0) {
        toast(
          `${pluralize(data.skipped.length, "exercise")} from this template ${data.skipped.length === 1 ? "is" : "are"} not in the library and ${data.skipped.length === 1 ? "was" : "were"} left out.`,
          "warning"
        );
      }
      setIsNewOpen(false);
      startNavigation(() => router.push(`/workouts/routines/${data.routine.id}`));
    } catch (err) {
      setDialogError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const duplicateRoutine = async (routine: RoutineSummaryDTO) => {
    setBusy(`duplicate:${routine.id}`);
    try {
      await api(`/api/routines/${routine.id}/duplicate`, { method: "POST" });
      toast("Routine duplicated", "success");
      refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const openDay = (dayOfWeek: WeekdayKey) => {
    const day = days.find((item) => item.dayOfWeek === dayOfWeek);
    const planned = (day?.routines ?? []).filter((item) => !routineDelete.isHidden(item.id)).map((item) => item.id);
    setDayDraft(planned);
    setDayMode(planned.length > 1 ? "two" : "one");
    setEditingDay(dayOfWeek);
  };

  const toggleDraft = (routineId: string) =>
    setDayDraft((current) =>
      current.includes(routineId)
        ? current.filter((id) => id !== routineId)
        : current.length < MAX_SESSIONS_PER_DAY
          ? [...current, routineId]
          : current
    );

  const setDayPlan = async (dayOfWeek: WeekdayKey, choice: { routineIds: string[]; isRestDay: boolean }) => {
    const before = plan;
    const picked = choice.routineIds
      .map((id) => routines.find((item) => item.id === id))
      .filter((routine): routine is RoutineSummaryDTO => Boolean(routine));
    const next = days.map((day) =>
      day.dayOfWeek === dayOfWeek
        ? {
            ...day,
            routineId: picked[0]?.id ?? null,
            routineName: picked[0]?.name ?? null,
            // Kind and length come back from the server with the hints.
            routines: picked.map(
              (routine) =>
                day.routines.find((item) => item.id === routine.id) ?? { id: routine.id, name: routine.name, kind: "gym" as const, minutes: 0 }
            ),
            isRestDay: picked.length === 0 && choice.isRestDay,
          }
        : day
    );
    setPlan({ source: schedule, days: next, hints: plan.hints });
    setEditingDay(null);
    const save = ++daySaveCount.current;
    try {
      markDashboardStale();
      const saved = await api<{ days: WeeklyScheduleDayDTO[]; hints: WeekHint[] }>("/api/user/weekly-routine", {
        method: "PUT",
        body: {
          days: next.map((day) => ({
            dayOfWeek: day.dayOfWeek,
            routineIds: day.routines.map((item) => item.id),
            isRestDay: day.isRestDay,
          })),
        },
      });
      // The saved week and its hints at once; fresh server data replaces them on the refresh.
      if (save === daySaveCount.current) {
        setPlan((current) => (current.source === schedule ? { source: schedule, days: saved.days, hints: saved.hints } : current));
      }
      refresh();
    } catch (err) {
      if (save === daySaveCount.current) setPlan(before);
      toast(errorMessage(err, "The week plan could not be saved."), "error");
    }
  };

  const openNewRoutine = () => {
    setNewName("");
    setDialogError(null);
    setIsNewOpen(true);
  };

  const openPastWorkout = () => {
    setPastStart(toDateTimeLocalValue(new Date(Date.now() - 60 * 60_000)));
    setPastRoutineId("");
    setDialogError(null);
    setIsPastOpen(true);
  };

  const startPastWorkout = () => {
    const startedAt = new Date(pastStart);
    if (Number.isNaN(startedAt.getTime())) {
      setDialogError("Choose the date and time of the workout.");
      return;
    }
    if (startedAt.getTime() > Date.now()) {
      setDialogError("That time is in the future. Choose when the workout actually happened.");
      return;
    }
    setIsPastOpen(false);
    start({ startedAt: startedAt.toISOString(), ...(pastRoutineId ? { routineId: pastRoutineId } : {}) }, "past");
  };

  // The guide's "Create your first routine" link ("/workouts?sheet=new-routine").
  useSheetParam("new-routine", openNewRoutine);
  // The guide's "Log a ride or other cardio" link ("/workouts?sheet=add-cardio").
  useSheetParam("add-cardio", () => setIsCardioOpen(true));
  // The guide's "Let the Coach build your week" link ("/workouts?sheet=coach-week").
  useSheetParam("coach-week", () => setIsCoachWeekOpen(true));

  const editingDayPlan = editingDay ? days.find((day) => day.dayOfWeek === editingDay) : undefined;
  const editingIds = (editingDayPlan?.routines ?? []).map((item) => item.id);
  const isDraftChanged = dayDraft.length !== editingIds.length || dayDraft.some((id, index) => id !== editingIds[index]);

  return (
    <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
      <div className="lg:col-span-2">
        <TrainNav current="workouts" />
      </div>

      <div className="space-y-3">
        <TodayBar
          active={active}
          todayRoutine={todayRoutine}
          laterRoutine={todayState.later}
          position={todayState.position}
          isRestDay={Boolean(todayPlan && !todayPlan.routineId && todayPlan.isRestDay)}
          doneToday={doneToday}
          volumeLabel={(session) => (session.totals.volumeKg > 0 ? formatVolume(session.totals.volumeKg, weightUnit) : null)}
          isBusy={isBusy}
          startKey={startKey}
          isResuming={starter.isNavigating}
          onResume={() => active && starter.open(active.id)}
          onDiscard={() => {
            setDialogError(null);
            setIsDiscardOpen(true);
          }}
          onStart={start}
          onChoose={visibleRoutines.length > 0 ? () => setIsPickerOpen(true) : null}
        />

        <WeekPlan
          days={days}
          weekDates={weekDates}
          todayKey={todayKey}
          doneDates={doneDates}
          hasActive={Boolean(active && !active.isPastLog)}
          routineNames={visibleRoutines.map((routine) => routine.name)}
          hints={plan.hints}
          onEdit={openDay}
          onBuild={() => setIsCoachWeekOpen(true)}
        />

        {cardioActivities.length > 0 && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setIsCardioOpen(true)}
            className="flex min-h-16 w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-2.5 text-start transition-colors hover:bg-elevated/60 active:bg-elevated cursor-pointer"
          >
            <span className="min-w-0 flex-1">
              <span className={cn(ROW_LABEL, "block")}>Add cardio</span>
              <span className={cn(META, "mt-0.5 block")}>Log a ride, run, walk or other cardio</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
          </button>
        )}
      </div>

      <section aria-labelledby="routines-title" className="space-y-2">
        <SectionHeader
          id="routines-title"
          size="md"
          title="My routines"
          trailing={
            visibleRoutines.length > 0 ? (
              <button type="button" onClick={openNewRoutine} aria-haspopup="dialog" className={cn(QUIET, "-my-2 text-ink")}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New routine
              </button>
            ) : undefined
          }
        />

        {visibleRoutines.length === 0 ? (
          <EmptyState
            title="Build your first routine"
            description="A routine is a workout you repeat, like “Push day”. Create one, or start from a template."
            actions={
              <>
                <Button startContent={<Plus className="h-4 w-4" />} onClick={openNewRoutine}>
                  Create routine
                </Button>
                <Button variant="secondary" isLoading={startKey === "empty"} disabled={isBusy} onClick={() => start({}, "empty")}>
                  Start empty workout
                </Button>
              </>
            }
          />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {visibleRoutines.map((routine) => (
              <RoutineRow
                key={routine.id}
                routine={routine}
                isActive={Boolean(active && active.routineId === routine.id)}
                lastDone={relativeInstantLabel(routine.lastPerformedAt, today, timezone)}
                isStarting={startKey === `start:${routine.id}`}
                disabled={isBusy}
                onStart={() => start({ routineId: routine.id }, `start:${routine.id}`)}
                onDuplicate={() => void duplicateRoutine(routine)}
                onDelete={() => routineDelete.remove(routine)}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Moved out of today's card: quiet, at the bottom of the page. */}
      <div className="flex flex-wrap items-center justify-center gap-x-5 lg:col-span-2">
        <button type="button" disabled={isBusy} onClick={() => start({}, "empty")} className={QUIET}>
          {startKey === "empty" ? "Starting…" : "Empty workout"}
        </button>
        <button type="button" disabled={isBusy} onClick={openPastWorkout} className={QUIET}>
          {startKey === "past" ? "Opening…" : "Log a past workout"}
        </button>
      </div>

      {/* Day plan */}
      <Sheet
        isOpen={Boolean(editingDay)}
        onClose={() => setEditingDay(null)}
        title={editingDay ? WEEKDAY_LABELS[editingDay] : "Day"}
        description={dayMode === "two" ? "Choose up to two, in the order you train them." : "What do you train on this day?"}
        size="sm"
        footer={
          editingDay && dayMode === "two" ? (
            <Button
              size="xl"
              fullWidth
              disabled={!isDraftChanged}
              onClick={() => void setDayPlan(editingDay, { routineIds: dayDraft, isRestDay: false })}
            >
              Save
            </Button>
          ) : undefined
        }
      >
        {editingDay && dayMode === "one" && (
          <div className="-mx-1">
            <div role="radiogroup" aria-label="Plan for this day" className="space-y-0.5">
              {visibleRoutines.map((routine) => (
                <DayOption
                  key={routine.id}
                  label={routine.name}
                  detail={pluralize(routine.exerciseCount, "exercise")}
                  selected={dayDraft.length === 1 && dayDraft[0] === routine.id}
                  onSelect={() => void setDayPlan(editingDay, { routineIds: [routine.id], isRestDay: false })}
                />
              ))}
              <DayOption
                label="Rest day"
                selected={dayDraft.length === 0 && Boolean(editingDayPlan?.isRestDay)}
                onSelect={() => void setDayPlan(editingDay, { routineIds: [], isRestDay: true })}
              />
              <DayOption
                label="Not planned"
                selected={dayDraft.length === 0 && !editingDayPlan?.isRestDay}
                onSelect={() => void setDayPlan(editingDay, { routineIds: [], isRestDay: false })}
              />
              {visibleRoutines.length === 0 && (
                <p className="px-3 pt-2 text-sm text-ink-2">Create a routine first to plan it on a day.</p>
              )}
            </div>
            {visibleRoutines.length > 1 && (
              <button type="button" className={cn(QUIET, "mt-1 w-full")} onClick={() => setDayMode("two")}>
                Two sessions on this day
              </button>
            )}
          </div>
        )}
        {editingDay && dayMode === "two" && (
          <div className="-mx-1 space-y-0.5">
            {visibleRoutines.length > 0 && (
              <div role="group" aria-label="Sessions on this day" className="space-y-0.5">
                {visibleRoutines.map((routine) => {
                  const order = dayDraft.indexOf(routine.id);
                  return (
                    <DayOption
                      key={routine.id}
                      multiple
                      label={routine.name}
                      detail={pluralize(routine.exerciseCount, "exercise")}
                      selected={order !== -1}
                      order={order === -1 ? null : order + 1}
                      disabled={order === -1 && dayDraft.length >= MAX_SESSIONS_PER_DAY}
                      onSelect={() => toggleDraft(routine.id)}
                    />
                  );
                })}
                {dayDraft.length >= MAX_SESSIONS_PER_DAY && (
                  <p className="px-3 py-1 text-[13px] leading-[18px] text-ink-2">Two a day at most. Tap one to take it off.</p>
                )}
              </div>
            )}
            <div role="radiogroup" aria-label="Or no session" className="space-y-0.5">
              <DayOption
                label="Rest day"
                selected={dayDraft.length === 0 && Boolean(editingDayPlan?.isRestDay)}
                onSelect={() => void setDayPlan(editingDay, { routineIds: [], isRestDay: true })}
              />
              <DayOption
                label="Not planned"
                selected={dayDraft.length === 0 && !editingDayPlan?.isRestDay}
                onSelect={() => void setDayPlan(editingDay, { routineIds: [], isRestDay: false })}
              />
            </div>
          </div>
        )}
      </Sheet>

      {/* New routine */}
      <Sheet
        isOpen={isNewOpen}
        onClose={() => {
          if (!isBusy) setIsNewOpen(false);
        }}
        title="New routine"
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const name = newName.trim();
            if (!name) {
              setDialogError("Give the routine a name.");
              return;
            }
            void createRoutine({ name }, "create");
          }}
        >
          <Input
            label="Name"
            value={newName}
            onChange={(event) => {
              setNewName(event.target.value.slice(0, 80));
              if (dialogError) setDialogError(null);
            }}
            placeholder="Push day"
            autoComplete="off"
            data-autofocus
            isInvalid={Boolean(dialogError)}
            errorMessage={dialogError ?? undefined}
          />
          <Button type="submit" size="xl" fullWidth isLoading={busy === "create"} disabled={isBusy}>
            Create and add exercises
          </Button>
        </form>

        {templates.length > 0 && (
          <section aria-labelledby="templates-title" className="mt-5 space-y-2">
            <SectionHeader as="h3" id="templates-title" size="md" title="Or start from a template" />
            <ul className="divide-y divide-line overflow-hidden rounded-control border border-line">
              {templates.map((template) => (
                <li key={template.id}>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void createRoutine({ name: template.name, templateId: template.id }, `template:${template.id}`)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start transition-colors hover:bg-elevated/60 disabled:opacity-50 cursor-pointer"
                  >
                    <span className="min-w-0 flex-1">
                      <span className={cn(ROW_LABEL, "block")}>{template.name}</span>
                      <span className={cn(META, "mt-0.5 block")}>
                        {pluralize(template.exerciseCount, "exercise")} · {template.description}
                      </span>
                    </span>
                    <span className="shrink-0 text-[13px] font-medium text-ink-2">
                      {busy === `template:${template.id}` ? "Adding…" : "Use"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Sheet>

      {/* Past workout */}
      <Sheet
        isOpen={isPastOpen}
        onClose={() => setIsPastOpen(false)}
        title="Log a past workout"
        description="For a workout you already did. You enter the exercises and sets next."
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="xl" className="text-section" onClick={() => setIsPastOpen(false)}>
              Cancel
            </Button>
            <Button size="xl" onClick={startPastWorkout}>
              Continue
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Input
            label="When did it start?"
            type="datetime-local"
            value={pastStart}
            max={toDateTimeLocalValue(new Date())}
            onChange={(event) => {
              setPastStart(event.target.value);
              if (dialogError) setDialogError(null);
            }}
            isInvalid={Boolean(dialogError)}
            errorMessage={dialogError ?? undefined}
          />
          {visibleRoutines.length > 0 && (
            <Select<string>
              label="Routine (optional)"
              options={[
                { value: "", label: "No routine: I will add the exercises" },
                ...visibleRoutines.map((routine) => ({ value: routine.id, label: routine.name })),
              ]}
              value={pastRoutineId}
              onChange={(value) => setPastRoutineId(value)}
            />
          )}
        </div>
      </Sheet>

      {!active && (
        <StartWorkoutSheet
          isOpen={isPickerOpen}
          onClose={() => setIsPickerOpen(false)}
          routines={visibleRoutines}
          plannedRoutineIds={pickerPlannedIds}
          today={today}
          starter={starter}
        />
      )}

      <AddCardioSheet
        isOpen={isCardioOpen}
        onClose={() => setIsCardioOpen(false)}
        activities={cardioActivities}
        onImport={() => {
          setIsCardioOpen(false);
          setIsImportOpen(true);
        }}
      />
      <ImportFileSheet isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} activities={cardioActivities} />

      <CoachWeekSheet
        isOpen={isCoachWeekOpen}
        onClose={() => setIsCoachWeekOpen(false)}
        days={days}
        hasRoutines={visibleRoutines.length > 0}
        onApplied={(saved) => {
          // The saved week and its hints at once; the refresh brings the new routines and fresh data.
          daySaveCount.current += 1;
          setPlan({ source: schedule, days: saved.days, hints: saved.hints });
          refresh();
        }}
      />

      {starter.dialog}

      <ConfirmDialog
        isOpen={isDiscardOpen}
        onCancel={() => setIsDiscardOpen(false)}
        onConfirm={async () => {
          if (!active) return;
          if (await discardSession(active.id)) {
            setIsDiscardOpen(false);
            toast("Workout discarded", "success");
            refresh();
          }
        }}
        title="Discard this workout?"
        message={`Everything logged in "${active?.name || "this workout"}" will be deleted. Your routines and past workouts are not affected.`}
        confirmLabel="Discard workout"
        cancelLabel="Keep it"
        destructive
        isWorking={busy === "discard"}
        error={dialogError}
      />
    </div>
  );
}

interface TodayBarProps {
  active: SessionSummaryDTO | null;
  /** The planned routine to start next (the first one not done). */
  todayRoutine: RoutineSummaryDTO | null;
  /** On a day with two planned sessions: the other one still to do. */
  laterRoutine: RoutineSummaryDTO | null;
  /** On a day with two planned sessions: which one `todayRoutine` is. */
  position: 1 | 2 | null;
  isRestDay: boolean;
  /** Workouts finished today, newest first. */
  doneToday: SessionSummaryDTO[];
  volumeLabel: (session: SessionSummaryDTO) => string | null;
  isBusy: boolean;
  startKey: string | null;
  isResuming: boolean;
  onResume: () => void;
  onDiscard: () => void;
  onStart: (input: StartInput, key: string) => void;
  /** Opens the routine picker; null when there are no routines to choose from. */
  onChoose: (() => void) | null;
}

const LABEL = "text-[13px] leading-[18px] font-medium";
const SUB = "text-sm text-ink-2";
const TITLE = "truncate text-lg font-semibold tracking-[-0.015em] text-ink";

/** What to do now: resume, start today's routine, or start any other one. */
function TodayBar({
  active,
  todayRoutine,
  laterRoutine,
  position,
  isRestDay,
  doneToday,
  volumeLabel,
  isBusy,
  startKey,
  isResuming,
  onResume,
  onDiscard,
  onStart,
  onChoose,
}: TodayBarProps) {
  const elapsed = useElapsed(active && !active.isPastLog ? active.startedAt : null);

  if (active) {
    return (
      <Surface as="section" aria-label="Workout in progress" className="flex items-center gap-3 border-s-[3px] border-s-accent">
        <div className="min-w-0 flex-1">
          <p className="mb-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-accent">
            <span className="h-[7px] w-[7px] rounded-full bg-accent animate-live" aria-hidden="true" />
            {active.isPastLog ? (
              "Unfinished workout log"
            ) : (
              <>
                In progress ·{" "}
                <span className="font-mono tabular-nums" suppressHydrationWarning>
                  {formatDuration(elapsed)}
                </span>
              </>
            )}
          </p>
          <h2 className={TITLE}>{active.name}</h2>
          <p className={cn(SUB, "mt-0.5")}>
            {active.totals.completedSets} of {pluralize(active.totals.totalSets, "set")}
          </p>
        </div>
        <Button size="comfy" startContent={<Play className="h-4 w-4" />} isLoading={isResuming} onClick={onResume}>
          Resume
        </Button>
        <Popover
          role="menu"
          label="Workout options"
          align="end"
          className="w-56"
          triggerLabel="Workout options"
          triggerClassName="-me-2 grid h-11 w-9 shrink-0 place-items-center rounded-control text-ink-2 transition-colors hover:bg-elevated hover:text-ink"
          trigger={<MoreHorizontal className="h-5 w-5" aria-hidden="true" />}
        >
          {({ close }) => (
            <MenuItem
              tone="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onSelect={() => {
                close();
                onDiscard();
              }}
            >
              Discard workout
            </MenuItem>
          )}
        </Popover>
      </Surface>
    );
  }

  const done = doneToday[0] ?? null;
  const chooseLabel = todayRoutine ? "Start a different workout" : done ? "Start another workout" : "Choose a routine";
  const choose = onChoose ? (
    <button type="button" disabled={isBusy} aria-haspopup="dialog" onClick={onChoose} className={cn(QUIET, "w-full")}>
      {chooseLabel}
    </button>
  ) : null;

  // A planned session still to do comes first; with one planned, anything done today ends the plan.
  if (todayRoutine) {
    return (
      <Surface as="section" aria-label="Today" className={cn(choose && "pb-1.5")}>
        <p className={cn(LABEL, "text-ink-2")}>Planned for today{position ? ` · ${position} of 2` : ""}</p>
        <h2 className={cn(TITLE, "mt-0.5")}>{todayRoutine.name}</h2>
        <p className={cn(SUB, "mt-0.5 mb-3.5 truncate")}>
          {pluralize(todayRoutine.exerciseCount, "exercise")}
          {laterRoutine && ` · then ${laterRoutine.name}`}
        </p>
        {todayRoutine.exerciseCount > 0 ? (
          <Button
            size="xl"
            fullWidth
            isLoading={startKey === "today"}
            disabled={isBusy}
            onClick={() => onStart({ routineId: todayRoutine.id }, "today")}
          >
            Start workout
          </Button>
        ) : (
          <Link
            href={`/workouts/routines/${todayRoutine.id}`}
            className={buttonClasses({ variant: "secondary", size: "comfy", fullWidth: true })}
          >
            Add exercises
          </Link>
        )}
        {choose}
      </Surface>
    );
  }

  if (done) {
    const volume = volumeLabel(done);
    return (
      <Surface as="section" aria-label="Today" className={cn(choose && "pb-1.5")}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className={cn(LABEL, "mb-0.5 inline-flex items-center gap-1.5 text-ink-2")}>
              <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
              Done today
            </p>
            <h2 className={TITLE}>{done.name}</h2>
            <p className={cn(SUB, "mt-0.5 truncate")}>
              {sessionSummaryParts(done, () => volume).join(" · ")}
              {done.totals.prCount > 0 && <span className="text-warn"> · {pluralize(done.totals.prCount, "new record")}</span>}
            </p>
          </div>
          <Link href={`/workouts/history/${done.id}`} className={buttonClasses({ variant: "secondary", size: "comfy" })}>
            View
          </Link>
        </div>
        {choose && <div className="mt-2">{choose}</div>}
      </Surface>
    );
  }

  return (
    <Surface as="section" aria-label="Today" className={cn(choose && "pb-1.5")}>
      <h2 className="text-base font-semibold text-ink">{isRestDay ? "Rest day" : "Nothing planned today"}</h2>
      <p className={cn(SUB, "mt-0.5")}>
        {isRestDay
          ? "Recovery is part of training. You can still start a workout."
          : "Start any routine, or an empty workout and add exercises as you go."}
      </p>
      {choose && <div className="mt-1.5">{choose}</div>}
    </Surface>
  );
}

interface WeekPlanProps {
  days: WeeklyScheduleDayDTO[];
  weekDates: string[];
  todayKey: WeekdayKey;
  doneDates: ReadonlySet<string>;
  hasActive: boolean;
  /** Every routine's name, so two routines never get the same tag. */
  routineNames: string[];
  /** "Usually better: ..." under the week; they never block anything. */
  hints: WeekHint[];
  onEdit: (day: WeekdayKey) => void;
  /** Opens "Build my week" (the Coach's week). */
  onBuild: () => void;
}

/** The week as seven cells: routines (up to two) or rest, a bar when trained; tap a day to change it. */
function WeekPlan({ days, weekDates, todayKey, doneDates, hasActive, routineNames, hints, onEdit, onBuild }: WeekPlanProps) {
  // Every cell gets a second line when any day has two sessions, so the cells stay the same height.
  const twoLines = days.some((day) => day.routines.length > 1);
  return (
    <Surface as="section" aria-labelledby="week-title" className="px-3 pt-3.5 pb-2.5">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 id="week-title" className="text-section font-semibold text-ink">
          Week plan
        </h2>
        <span className="text-[13px] leading-[18px] text-ink-2">Tap a day to assign</span>
      </div>
      <ol className="mt-2.5 grid grid-cols-7 gap-1">
        {days.map((day, index) => {
          const key = day.dayOfWeek as WeekdayKey;
          const date = weekDates[index];
          const isToday = key === todayKey;
          const trained = date ? doneDates.has(date) : false;
          const name = WEEKDAY_LABELS[key];
          const status =
            day.routines.length > 0
              ? day.routines.map((item) => item.name).join(" and ")
              : day.isRestDay
                ? "Rest day"
                : "Not planned";
          return (
            <li key={key}>
              <button
                type="button"
                onClick={() => onEdit(key)}
                aria-haspopup="dialog"
                aria-label={`${name}${isToday ? ", today" : ""}: ${status}${trained ? ", trained" : ""}. Change`}
                title={date ? `${formatDateString(date, { weekday: "long", month: "short", day: "numeric" })} · ${status}` : status}
                className={cn(
                  "flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-chip border px-0.5 py-1.5 transition-colors cursor-pointer",
                  isToday ? "border-accent" : "border-transparent hover:bg-elevated/60"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("text-[13px] leading-[18px]", isToday ? "font-semibold text-accent" : "text-ink-3")}
                >
                  {name.slice(0, 1)}
                </span>
                {/* No side padding: a five-letter name ("Lower") has to fit a 375px phone. */}
                <span
                  aria-hidden="true"
                  className={cn("flex w-full flex-col items-center justify-center", twoLines ? "h-8" : "h-4")}
                >
                  {day.routines.length > 0 ? (
                    day.routines.map((item) => (
                      <span key={item.id} className="block max-w-full truncate text-xs font-medium text-ink">
                        {routineTag(item.name, routineNames)}
                      </span>
                    ))
                  ) : day.isRestDay ? (
                    <span className="text-xs font-medium text-ink-3">Rest</span>
                  ) : (
                    <Plus className="h-4 w-4 text-ink-3" />
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-[3px] w-[18px] rounded-[2px]",
                    trained ? "bg-ink" : isToday && hasActive ? "bg-accent" : "bg-transparent"
                  )}
                />
              </button>
            </li>
          );
        })}
      </ol>
      {hints.length > 0 && (
        <ul aria-label="Hints for this week" className="mt-2 space-y-1.5 border-t border-line px-1 pt-2.5">
          {hints.map((hint) => (
            <li key={hint.rule} className="text-[13px] leading-[18px] text-ink-2">
              {hint.message}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1.5 border-t border-line pt-0.5">
        <button type="button" aria-haspopup="dialog" onClick={onBuild} className={cn(QUIET, "w-full")}>
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Build my week
        </button>
      </div>
    </Surface>
  );
}

interface RoutineRowProps {
  routine: RoutineSummaryDTO;
  isActive: boolean;
  lastDone: string | null;
  isStarting: boolean;
  disabled: boolean;
  onStart: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/** "Last done Thursday", "Last done today", "Last done 6 days ago". */
function lastDoneText(label: string): string {
  return `Last done ${label === "Today" || label === "Yesterday" ? label.toLowerCase() : label}`;
}

/** One routine: the text opens the editor; Start and a menu on the right. */
function RoutineRow({ routine, isActive, lastDone, isStarting, disabled, onStart, onDuplicate, onDelete }: RoutineRowProps) {
  const href = `/workouts/routines/${routine.id}`;
  return (
    <li className="flex min-h-16 items-center gap-1 pe-1.5">
      <Link
        href={href}
        className="flex min-w-0 flex-1 flex-col justify-center self-stretch py-2.5 ps-4 pe-1 transition-colors hover:bg-elevated/60 active:bg-elevated"
      >
        <span className="block truncate text-section font-semibold text-ink">{routine.name}</span>
        <span className="mt-0.5 block truncate text-[13px] leading-[18px] text-ink-2">
          {pluralize(routine.exerciseCount, "exercise")} ·{" "}
          {isActive ? <span className="text-accent">In progress</span> : lastDone ? lastDoneText(lastDone) : "Not done yet"}
        </span>
      </Link>
      {routine.exerciseCount === 0 ? (
        <Link href={href} className={cn(buttonClasses({ variant: "secondary", size: "comfy" }), "ms-2")}>
          Add exercises
        </Link>
      ) : (
        <Button variant="secondary" size="comfy" className="ms-2" isLoading={isStarting} disabled={disabled} onClick={onStart}>
          Start
        </Button>
      )}
      <Popover
        role="menu"
        label={`${routine.name} options`}
        align="end"
        className="w-52"
        triggerLabel={`More options for ${routine.name}`}
        triggerClassName="grid h-11 w-9 shrink-0 place-items-center rounded-control text-ink-3 transition-colors hover:bg-elevated hover:text-ink"
        trigger={<MoreHorizontal className="h-5 w-5" aria-hidden="true" />}
      >
        {({ close }) => (
          <>
            <MenuItem icon={<Pencil className="h-4 w-4" />} href={href} onSelect={close}>
              Edit
            </MenuItem>
            <MenuItem
              icon={<Copy className="h-4 w-4" />}
              onSelect={() => {
                close();
                onDuplicate();
              }}
            >
              Duplicate
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              tone="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onSelect={() => {
                close();
                onDelete();
              }}
            >
              Delete
            </MenuItem>
          </>
        )}
      </Popover>
    </li>
  );
}

function DayOption({
  label,
  detail,
  selected,
  onSelect,
  multiple = false,
  order = null,
  disabled = false,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onSelect: () => void;
  /** One of several that can be chosen together (a checkbox), not one of a set (a radio). */
  multiple?: boolean;
  /** The chosen routine's place in the day (1 or 2), shown in its circle. */
  order?: number | null;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex min-h-13 w-full items-center gap-3 rounded-control px-3 py-2 text-start transition-colors",
        disabled ? "opacity-50" : "cursor-pointer",
        selected ? "bg-elevated" : !disabled && "hover:bg-elevated/60"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid h-5 w-5 shrink-0 place-items-center rounded-full border",
          selected ? "border-ink bg-ink text-ink-inverse" : "border-line-strong"
        )}
      >
        {selected &&
          (order ? (
            <span className="text-xs font-semibold leading-none">{order}</span>
          ) : (
            <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
          ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn(ROW_LABEL, "block truncate")}>{label}</span>
        {detail && <span className={cn(META, "block")}>{detail}</span>}
      </span>
    </button>
  );
}

export default TrainHub;
