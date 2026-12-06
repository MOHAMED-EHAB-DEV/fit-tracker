"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { HINT, META, NUMBER, ROW_LABEL } from "@/components/ui/Metric";
import { NumberField } from "@/components/ui/NumberField";
import { Sheet } from "@/components/ui/Sheet";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { EffortPicker } from "@/components/workout/cardio/EffortPicker";
import { newRequestId } from "@/components/workout/cardio/request-id";
import { useRideSupport } from "@/components/workout/ride/ride-store";
import { useIsNativeApp } from "@/hooks/useIsNativeApp";
import { api, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { activityOf, type ActivityKey } from "@/lib/workouts/activities";
import { CARDIO_LIMITS } from "@/lib/workouts/cardio-limits";
import { formatSpeed, toDateTimeLocalValue } from "@/lib/workouts/format";
import { cn } from "@/lib/utils";
import type { SessionDTO } from "@/lib/workouts/types";
import { NATIVE_RIDE_ACTIVITIES } from "@/services/webview-bridge";

/** Longest session the form takes: what calories credit at most (12 hours). */
export const CARDIO_FORM_MAX_MINUTES = 12 * 60;

/** Climb is asked for outdoors only; power where a meter or the machine shows it. */
const CLIMB_ACTIVITIES: ReadonlySet<ActivityKey> = new Set(["ride_outdoor", "run", "walk", "other"]);
const POWER_ACTIVITIES: ReadonlySet<ActivityKey> = new Set(["ride_outdoor", "ride_indoor", "row", "other"]);

export interface AddCardioSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** The activities that can be logged (an activity an admin archived is left out). */
  activities: ActivityKey[];
  /** Opens "Import a file" in place of this sheet; the row is left out without it. */
  onImport?: () => void;
}

interface FormState {
  finishedAt: string;
  minutes: number | null;
  km: number | null;
  effort: number | null;
  avgHr: number | null;
  maxHr: number | null;
  elevationGainM: number | null;
  avgPowerW: number | null;
  notes: string;
}

type Errors = Partial<Record<keyof FormState, string>>;

const emptyForm = (): FormState => ({
  finishedAt: toDateTimeLocalValue(new Date()),
  minutes: null,
  km: null,
  effort: null,
  avgHr: null,
  maxHr: null,
  elevationGainM: null,
  avgPowerW: null,
  notes: "",
});

function FieldLabel({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <p className="mb-1.5 text-[13px] font-medium text-ink-2">
      {children}
      {hint && <span className="font-normal text-ink-3"> {hint}</span>}
    </p>
  );
}

function validate(form: FormState, hasDistance: boolean): Errors {
  const errors: Errors = {};
  const finishedAt = new Date(form.finishedAt);
  if (!form.finishedAt || Number.isNaN(finishedAt.getTime())) errors.finishedAt = "Choose when you finished.";
  else if (finishedAt.getTime() > Date.now() + 5 * 60_000) errors.finishedAt = "That time is in the future.";
  if (form.minutes == null || form.minutes < 1) errors.minutes = "Enter how many minutes it took.";
  else if (form.minutes > CARDIO_FORM_MAX_MINUTES) errors.minutes = "Up to 12 hours (720 minutes).";
  if (hasDistance && form.km != null && (form.km <= 0 || form.km * 1000 > CARDIO_LIMITS.distanceM.max)) {
    errors.km = "Enter a distance up to 1,000 km, or leave it empty.";
  }
  const heart = CARDIO_LIMITS.heartRate;
  if (form.avgHr != null && (form.avgHr < heart.min || form.avgHr > heart.max)) errors.avgHr = `Between ${heart.min} and ${heart.max} bpm.`;
  if (form.maxHr != null && (form.maxHr < heart.min || form.maxHr > heart.max)) errors.maxHr = `Between ${heart.min} and ${heart.max} bpm.`;
  else if (form.maxHr != null && form.avgHr != null && form.maxHr < form.avgHr) errors.maxHr = "The maximum cannot be below the average.";
  if (form.elevationGainM != null && form.elevationGainM > CARDIO_LIMITS.elevationGainM.max) errors.elevationGainM = "Up to 20,000 m.";
  if (form.avgPowerW != null && form.avgPowerW > CARDIO_LIMITS.powerW.max) errors.avgPowerW = "Up to 2,500 W.";
  return errors;
}

/**
 * "Add cardio": pick the activity, then log a session that already happened
 * (activity, when, time, distance, effort; heart rate, climb, power and a
 * note under "More"). Saved in one request as a finished workout.
 */
export function AddCardioSheet({ isOpen, onClose, activities, onImport }: AddCardioSheetProps) {
  const router = useRouter();
  const { toast } = useToast();
  // Live GPS recording (Phase 6): only in an app whose bridge can record; the web says where it is.
  const canRecord = useRideSupport() === true && activities.some((key) => (NATIVE_RIDE_ACTIVITIES as readonly string[]).includes(key));
  const isNative = useIsNativeApp();
  const [activity, setActivity] = useState<ActivityKey | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isTimeEdited, setIsTimeEdited] = useState(false);
  // One id per set of values; any change makes a new one.
  const requestId = useRef<string | null>(null);
  // Choosing an activity, or "Change activity", replaces the focused control: focus goes to the sheet,
  // which reads out its new title.
  const stepRoot = useRef<HTMLElement | null>(null);
  const setStepRoot = (node: HTMLElement | null) => {
    stepRoot.current = node;
  };
  const shownActivity = useRef(activity);
  useLayoutEffect(() => {
    if (shownActivity.current === activity) return;
    shownActivity.current = activity;
    if (isOpen) stepRoot.current?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
  }, [activity, isOpen]);

  const definition = activity ? activityOf(activity) : null;
  const hasDistance = definition?.hasDistance ?? true;

  const reset = () => {
    setActivity(null);
    setIsTimeEdited(false);
    requestId.current = null;
    setForm(emptyForm());
    setIsMoreOpen(false);
    setErrors({});
    setFormError(null);
  };
  const close = () => {
    if (isSaving) return;
    onClose();
    reset();
  };
  const chooseActivity = (key: ActivityKey) => {
    setActivity(key);
    requestId.current = null;
    // "Finished at" starts at now when the form opens: Train can stay open for hours.
    if (!isTimeEdited) setForm((current) => ({ ...current, finishedAt: toDateTimeLocalValue(new Date()) }));
  };
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    if (key === "finishedAt") setIsTimeEdited(true);
    requestId.current = null;
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFormError(null);
    setForm((current) => ({ ...current, [key]: value }));
  };

  const save = async () => {
    if (!activity || isSaving) return;
    const found = validate(form, hasDistance);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      if (found.avgHr || found.maxHr || found.elevationGainM || found.avgPowerW) setIsMoreOpen(true);
      return;
    }
    setIsSaving(true);
    setFormError(null);
    requestId.current ??= newRequestId();
    try {
      const data = await api<{ session: SessionDTO }>("/api/sessions/cardio", {
        method: "POST",
        body: {
          requestId: requestId.current,
          activity,
          endedAt: new Date(form.finishedAt).toISOString(),
          durationSec: Math.round((form.minutes ?? 0) * 60),
          distanceM: hasDistance && form.km ? Math.round(form.km * 1000) : null,
          effort: form.effort,
          avgHr: form.avgHr,
          maxHr: form.maxHr,
          elevationGainM: CLIMB_ACTIVITIES.has(activity) ? form.elevationGainM : null,
          avgPowerW: POWER_ACTIVITIES.has(activity) ? form.avgPowerW : null,
          ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        },
      });
      markDashboardStale();
      onClose();
      reset();
      toast(`${definition?.label ?? "Cardio"} saved`, "success");
      router.push(`/workouts/history/${data.session.id}`);
    } catch (err) {
      setFormError(errorMessage(err, "The session could not be saved. Check your connection and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  // Step one: the activity.
  if (!activity || !definition) {
    return (
      <Sheet isOpen={isOpen} onClose={close} title="Add cardio" description="A ride, run, walk or other cardio you finished.">
        <div ref={setStepRoot} className="space-y-3">
          <ul className="divide-y divide-line overflow-hidden rounded-control border border-line">
            {activities.map((key) => {
              const option = activityOf(key);
              if (!option) return null;
              return (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => chooseActivity(key)}
                    className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-start transition-colors hover:bg-elevated/60 cursor-pointer"
                  >
                    <span className={cn(ROW_LABEL, "min-w-0 flex-1 truncate")}>{option.label}</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {onImport && (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                reset();
                onImport();
              }}
              className="flex min-h-16 w-full items-center gap-3 rounded-control border border-line px-4 py-2.5 text-start transition-colors hover:bg-elevated/60 cursor-pointer"
            >
              <span className="min-w-0 flex-1">
                <span className={cn(ROW_LABEL, "block")}>Import a file</span>
                <span className={cn(META, "mt-0.5 block")}>A FIT, TCX or GPX file from a watch</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
            </button>
          )}
          {canRecord && (
            <button
              type="button"
              onClick={() => {
                onClose();
                reset();
                router.push("/workouts/gps");
              }}
              className="flex min-h-16 w-full items-center gap-3 rounded-control border border-line px-4 py-2.5 text-start transition-colors hover:bg-elevated/60 cursor-pointer"
            >
              <span className="min-w-0 flex-1">
                <span className={cn(ROW_LABEL, "block")}>Record with GPS</span>
                <span className={cn(META, "mt-0.5 block")}>A ride, run or walk, live with this phone</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
            </button>
          )}
          {!isNative && <p className={cn(HINT, "px-1")}>Live recording needs the Android app.</p>}
        </div>
      </Sheet>
    );
  }

  const speed = hasDistance && form.km && form.minutes ? formatSpeed(form.km * 1000, form.minutes * 60) : null;

  return (
    <Sheet
      isOpen={isOpen}
      onClose={close}
      title={definition.label}
      description="Log a session you finished."
      footer={
        <Button size="xl" fullWidth isLoading={isSaving} onClick={() => void save()}>
          Save
        </Button>
      }
    >
      <form
        ref={setStepRoot}
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <button
          type="button"
          onClick={() => {
            setActivity(null);
            requestId.current = null;
            setErrors({});
            setFormError(null);
          }}
          disabled={isSaving}
          className="-ms-1 -mt-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-medium text-ink-2 transition-colors hover:text-ink cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Change activity
        </button>

        <Input
          label="Finished at"
          type="datetime-local"
          value={form.finishedAt}
          max={toDateTimeLocalValue(new Date())}
          onChange={(event) => set("finishedAt", event.target.value)}
          isInvalid={Boolean(errors.finishedAt)}
          errorMessage={errors.finishedAt}
        />

        <div className={cn("grid gap-3", hasDistance ? "grid-cols-2" : "grid-cols-1")}>
          <div>
            <FieldLabel>Time</FieldLabel>
            <NumberField
              label="Time in minutes"
              value={form.minutes}
              onChange={(value) => set("minutes", value)}
              max={CARDIO_FORM_MAX_MINUTES}
              suffix="min"
              isInvalid={Boolean(errors.minutes)}
              errorMessage={errors.minutes}
            />
          </div>
          {hasDistance && (
            <div>
              <FieldLabel hint="(optional)">Distance</FieldLabel>
              <NumberField
                label="Distance in kilometres (optional)"
                value={form.km}
                onChange={(value) => set("km", value)}
                decimals={2}
                max={1000}
                suffix="km"
                isInvalid={Boolean(errors.km)}
                errorMessage={errors.km}
              />
            </div>
          )}
        </div>
        {speed && (
          <p className={META}>
            Average speed <span className={cn(NUMBER, "text-ink")}>{speed.value}</span> {speed.unit}
          </p>
        )}

        <EffortPicker value={form.effort} onChange={(value) => set("effort", value)} disabled={isSaving} />

        <div className="border-t border-line pt-1">
          <button
            type="button"
            aria-expanded={isMoreOpen}
            onClick={() => setIsMoreOpen((open) => !open)}
            className="flex min-h-11 w-full items-center justify-between gap-2 text-start text-sm font-medium text-ink-2 transition-colors hover:text-ink cursor-pointer"
          >
            More: heart rate{CLIMB_ACTIVITIES.has(activity) ? ", climb" : ""}{POWER_ACTIVITIES.has(activity) ? ", power" : ""}, note
            <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", isMoreOpen && "rotate-180")} aria-hidden="true" />
          </button>
          {isMoreOpen && (
            <div className="space-y-3 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel>Average heart rate</FieldLabel>
                  <NumberField
                    label="Average heart rate in beats per minute"
                    value={form.avgHr}
                    onChange={(value) => set("avgHr", value)}
                    max={CARDIO_LIMITS.heartRate.max}
                    suffix="bpm"
                    isInvalid={Boolean(errors.avgHr)}
                    errorMessage={errors.avgHr}
                  />
                </div>
                <div>
                  <FieldLabel>Maximum heart rate</FieldLabel>
                  <NumberField
                    label="Maximum heart rate in beats per minute"
                    value={form.maxHr}
                    onChange={(value) => set("maxHr", value)}
                    max={CARDIO_LIMITS.heartRate.max}
                    suffix="bpm"
                    isInvalid={Boolean(errors.maxHr)}
                    errorMessage={errors.maxHr}
                  />
                </div>
              </div>
              {(CLIMB_ACTIVITIES.has(activity) || POWER_ACTIVITIES.has(activity)) && (
                <div className="grid grid-cols-2 gap-3">
                  {CLIMB_ACTIVITIES.has(activity) && (
                    <div>
                      <FieldLabel>Climb</FieldLabel>
                      <NumberField
                        label="Climb in metres"
                        value={form.elevationGainM}
                        onChange={(value) => set("elevationGainM", value)}
                        max={CARDIO_LIMITS.elevationGainM.max}
                        suffix="m"
                        isInvalid={Boolean(errors.elevationGainM)}
                        errorMessage={errors.elevationGainM}
                      />
                    </div>
                  )}
                  {POWER_ACTIVITIES.has(activity) && (
                    <div>
                      <FieldLabel>Average power</FieldLabel>
                      <NumberField
                        label="Average power in watts"
                        value={form.avgPowerW}
                        onChange={(value) => set("avgPowerW", value)}
                        max={CARDIO_LIMITS.powerW.max}
                        suffix="W"
                        isInvalid={Boolean(errors.avgPowerW)}
                        errorMessage={errors.avgPowerW}
                      />
                    </div>
                  )}
                </div>
              )}
              <Textarea
                label="Note"
                value={form.notes}
                onChange={(event) => set("notes", event.target.value.slice(0, 1000))}
                rows={2}
                placeholder="Route, weather, how it felt"
              />
            </div>
          )}
        </div>

        {formError && (
          <p role="alert" className="rounded-control border border-line bg-surface px-3 py-2.5 text-sm text-danger">
            {formError}
          </p>
        )}
      </form>
    </Sheet>
  );
}

export default AddCardioSheet;
