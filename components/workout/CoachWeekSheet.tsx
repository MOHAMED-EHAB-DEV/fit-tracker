"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeftRight, ChevronLeft, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { FIELD_DESCRIPTION, FIELD_LABEL } from "@/components/ui/field-styles";
import { IconButton } from "@/components/ui/IconButton";
import { META, ROW_LABEL } from "@/components/ui/Metric";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { SuggestedCard } from "@/components/ui/SuggestedCard";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import type { WeekHint } from "@/lib/training/rules";
import type { BikeAccess, BlockInfo } from "@/lib/training/blocks";
import {
  LONGEST_SESSION_CHOICES,
  entryForBlock,
  entryForRoutine,
  proposalHints,
  type ProposedDay,
  type RoutineSource,
  type WeekEntry,
  type WeekForm,
  type WeekPriority,
  type WeekProposal,
  type WeekRoutine,
} from "@/lib/training/week-builder";
import type { WeekdayKey } from "@/lib/time";
import { cn } from "@/lib/utils";
import { pluralize } from "@/lib/workouts/format";
import type { WeeklyScheduleDayDTO } from "@/lib/workouts/types";

/** What POST /api/training/week/generate answers. */
interface GenerateResponse {
  proposal: WeekProposal;
  modelUsed: string | null;
  routines: WeekRoutine[];
  blocks: BlockInfo[];
  recentWeeklyLoads: number[];
}

const DAY_LABELS: Record<WeekdayKey, string> = {
  sunday: "Sunday",
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
};

const PRIORITY_OPTIONS: ReadonlyArray<{ value: WeekPriority; label: string }> = [
  { value: "riding", label: "Riding" },
  { value: "strength", label: "Strength" },
  { value: "both", label: "Both" },
  { value: "fat_loss", label: "Fat loss" },
];

const BIKE_OPTIONS: ReadonlyArray<{ value: BikeAccess; label: string }> = [
  { value: "outdoor", label: "Outdoor" },
  { value: "indoor", label: "Indoor" },
  { value: "both", label: "Both" },
  { value: "none", label: "None" },
];

const SOURCE_OPTIONS: ReadonlyArray<{ value: RoutineSource; label: string }> = [
  { value: "mine", label: "Use my routines" },
  { value: "coach", label: "Let the Coach choose" },
];

const minutesLabel = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

const LONGEST_OPTIONS = LONGEST_SESSION_CHOICES.map((minutes) => ({ value: minutes, label: minutesLabel(minutes) }));

const refKey = (entry: WeekEntry) => `${entry.ref.type}:${entry.ref.id}`;

type Step = "form" | "proposal" | "swap";

export interface CoachWeekSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** The week in the user's order, to start the free days from the days planned now. */
  days: WeeklyScheduleDayDTO[];
  /** Whether the user has routines of their own ("Use my routines" first when so). */
  hasRoutines: boolean;
  /** The saved week and its hints, after "Apply week". */
  onApplied: (saved: { days: WeeklyScheduleDayDTO[]; hints: WeekHint[] }) => void;
}

/**
 * "Build my week": a few answers, then the Coach's week (or the one built by
 * rules) in the Suggested container. Sessions can be swapped or removed; the
 * hints follow every change. Nothing is saved until "Apply week".
 */
export function CoachWeekSheet({ isOpen, onClose, days, hasRoutines, onApplied }: CoachWeekSheetProps) {
  const { toast } = useToast();
  const weekDays = days.map((day) => day.dayOfWeek as WeekdayKey);
  const [step, setStep] = useState<Step>("form");
  const [form, setForm] = useState<WeekForm>(() => ({
    priority: "riding",
    freeDays: days.filter((day) => day.routines.length > 0).map((day) => day.dayOfWeek as WeekdayKey),
    sessionsPerDay: 1,
    longestMinutes: 90,
    bike: "outdoor",
    source: hasRoutines ? "mine" : "coach",
  }));
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [week, setWeek] = useState<ProposedDay[]>([]);
  const [swapping, setSwapping] = useState<{ day: WeekdayKey; index: number } | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  // An empty first child of the sheet's scrolling body: each step opens at its top, and the week comes
  // back where it was left after a swap.
  const topRef = useRef<HTMLDivElement>(null);
  const weekScroll = useRef(0);
  // Where focus goes once the sheet shows something else (the control that had it is gone): the sheet
  // itself, which reads out its new title, or the row the user came back to.
  const focusNext = useRef<(() => HTMLElement | null | undefined) | null>(null);
  const sheetPanel = () => topRef.current?.closest<HTMLElement>('[role="dialog"]');
  const inBody = (selector: string) => () => topRef.current?.parentElement?.querySelector<HTMLElement>(selector) ?? sheetPanel();

  useLayoutEffect(() => {
    const body = topRef.current?.parentElement;
    if (body) body.scrollTop = step === "proposal" ? weekScroll.current : 0;
  }, [step]);

  useLayoutEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (isOpen) target()?.focus({ preventScroll: true });
  });

  const set = <K extends keyof WeekForm>(key: K, value: WeekForm[K]) => setForm((current) => ({ ...current, [key]: value }));
  const toggleDay = (day: WeekdayKey) =>
    set("freeDays", form.freeDays.includes(day) ? form.freeDays.filter((item) => item !== day) : [...form.freeDays, day]);

  const close = () => {
    // A save in flight finishes first; a week still being built can be left (it waits for the next opening).
    if (isApplying) return;
    onClose();
    setSwapping(null);
    if (step === "swap") setStep("proposal");
  };

  const build = async () => {
    setIsBuilding(true);
    try {
      const response = await api<GenerateResponse>("/api/training/week/generate", { method: "POST", body: form });
      setResult(response);
      setWeek(response.proposal.days);
      weekScroll.current = 0;
      focusNext.current = sheetPanel;
      setStep("proposal");
    } catch (err) {
      toast(errorMessage(err, "The week could not be built. Please try again."), "error");
    } finally {
      setIsBuilding(false);
    }
  };

  const applyWeek = async () => {
    setIsApplying(true);
    try {
      const saved = await api<{ days: WeeklyScheduleDayDTO[]; hints: WeekHint[]; skipped: string[] }>("/api/training/week/apply", {
        method: "POST",
        body: { days: week.map((day) => ({ dayOfWeek: day.dayOfWeek, entries: day.entries.map((entry) => entry.ref) })) },
      });
      markDashboardStale();
      onApplied(saved);
      const skipped = saved.skipped?.length ?? 0;
      if (skipped > 0) {
        toast(
          `Week saved. ${pluralize(skipped, "exercise")} of the Coach's sessions ${skipped === 1 ? "is" : "are"} not in the library and ${skipped === 1 ? "was" : "were"} left out.`,
          "warning"
        );
      } else {
        toast("Week saved", "success");
      }
      setIsApplying(false);
      onClose();
      setStep("form");
    } catch (err) {
      setIsApplying(false);
      toast(errorMessage(err, "The week could not be saved."), "error");
    }
  };

  const removeEntry = (day: WeekdayKey, index: number) => {
    focusNext.current = inBody(`[data-day="${day}"]`);
    setWeek((current) =>
      current.map((item) => (item.dayOfWeek === day ? { ...item, entries: item.entries.filter((_, position) => position !== index) } : item))
    );
  };

  const backToWeek = () => {
    if (swapping) focusNext.current = inBody(`[data-swap="${swapping.day}-${swapping.index}"]`);
    setSwapping(null);
    setStep("proposal");
  };

  const replaceEntry = (entry: WeekEntry) => {
    if (!swapping) return;
    setWeek((current) =>
      current.map((item) =>
        item.dayOfWeek === swapping.day
          ? { ...item, entries: item.entries.map((existing, position) => (position === swapping.index ? entry : existing)) }
          : item
      )
    );
    backToWeek();
  };

  const hints = result ? proposalHints(week, result.recentWeeklyLoads) : [];
  const sessionCount = week.reduce((sum, day) => sum + day.entries.length, 0);

  // What a session can be swapped for: the user's routines, then the Coach's blocks; within the longest session,
  // and not one already on that day.
  const swapDay = swapping ? week.find((day) => day.dayOfWeek === swapping.day) : undefined;
  const swapCurrent = swapping && swapDay ? swapDay.entries[swapping.index] : undefined;
  const taken = new Set((swapDay?.entries ?? []).map(refKey));
  const fits = (entry: WeekEntry) => entry.minutes <= form.longestMinutes && !taken.has(refKey(entry));
  const swapRoutines = (result?.routines ?? []).map((routine) => entryForRoutine(routine)).filter(fits);
  // A block the user already has a routine for (made by an earlier "Apply week") is listed as that routine.
  const madeBlocks = new Set((result?.routines ?? []).flatMap((routine) => (routine.blockKey ? [routine.blockKey] : [])));
  const swapBlocks = (result?.blocks ?? [])
    .filter((block) => !madeBlocks.has(block.id))
    .map((block) => entryForBlock(block, block.summary))
    .filter(fits);

  const title = step === "swap" && swapCurrent ? `Swap ${swapCurrent.name}` : "Build my week";
  const description =
    step === "form"
      ? "The Coach plans a week from your answers. Nothing is saved until you apply it."
      : step === "proposal"
        ? "Swap or remove sessions, then apply the week."
        : swapping
          ? `${DAY_LABELS[swapping.day]}: choose what to do instead.`
          : undefined;

  const footer =
    step === "form" ? (
      <Button size="xl" fullWidth isLoading={isBuilding} disabled={form.freeDays.length === 0} onClick={() => void build()}>
        Build my week
      </Button>
    ) : step === "proposal" ? (
      // The footer is a right-aligned flex row: the grid takes its whole width (as in "Plan my day").
      <div className="grid w-full grid-cols-[auto_1fr] gap-2">
        <Button
          variant="ghost"
          size="comfy"
          disabled={isApplying}
          onClick={() => {
            focusNext.current = sheetPanel;
            setStep("form");
          }}
        >
          Change answers
        </Button>
        <Button size="xl" isLoading={isApplying} disabled={sessionCount === 0} onClick={() => void applyWeek()}>
          Apply week
        </Button>
      </div>
    ) : undefined;

  return (
    <Sheet isOpen={isOpen} onClose={close} title={title} description={description} footer={footer}>
      <div ref={topRef} aria-hidden="true" />
      {step === "form" && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className={FIELD_LABEL}>What matters most</p>
            <SegmentedControl
              label="What matters most"
              value={form.priority}
              options={PRIORITY_OPTIONS}
              onChange={(value) => set("priority", value)}
              className="w-full"
            />
            {form.priority === "fat_loss" && <p className={FIELD_DESCRIPTION}>Riding and strength together.</p>}
          </div>

          <div className="space-y-1.5">
            <p className={FIELD_LABEL}>Free days</p>
            <div role="group" aria-label="Free days" className="flex gap-1">
              {weekDays.map((day) => (
                <FilterChip
                  key={day}
                  selected={form.freeDays.includes(day)}
                  onClick={() => toggleDay(day)}
                  className="min-w-0 flex-1 justify-center px-0"
                >
                  <span aria-hidden="true">{DAY_LABELS[day].slice(0, 2)}</span>
                  <span className="sr-only">{DAY_LABELS[day]}</span>
                </FilterChip>
              ))}
            </div>
            {form.freeDays.length === 0 && <p className={FIELD_DESCRIPTION}>Choose at least one day.</p>}
          </div>

          <div className="space-y-1.5">
            <p className={FIELD_LABEL}>Sessions a day</p>
            <SegmentedControl
              label="Sessions a day"
              value={String(form.sessionsPerDay) as "1" | "2"}
              options={[
                { value: "1", label: "One" },
                { value: "2", label: "Up to two" },
              ]}
              onChange={(value) => set("sessionsPerDay", value === "2" ? 2 : 1)}
              className="w-full"
            />
          </div>

          <Select
            label="Longest session"
            value={form.longestMinutes}
            options={LONGEST_OPTIONS}
            onChange={(value) => set("longestMinutes", value)}
          />

          <div className="space-y-1.5">
            <p className={FIELD_LABEL}>Bike</p>
            <SegmentedControl label="Bike" value={form.bike} options={BIKE_OPTIONS} onChange={(value) => set("bike", value)} className="w-full" />
            {form.bike === "none" && <p className={FIELD_DESCRIPTION}>Cardio sessions become runs.</p>}
          </div>

          <div className="space-y-1.5">
            <p className={FIELD_LABEL}>Routines</p>
            <SegmentedControl
              label="Routines"
              value={form.source}
              options={SOURCE_OPTIONS}
              onChange={(value) => set("source", value)}
              className="w-full"
            />
          </div>
        </div>
      )}

      {step === "proposal" && result && (
        <div className="space-y-3">
          <SuggestedCard meta={result.proposal.builtWithoutAi ? "Built without AI" : "From the Coach"}>
            {result.proposal.summary && <p className={cn(META, "mb-2")}>{result.proposal.summary}</p>}
            <ul aria-label="Proposed week" className="-mx-1 divide-y divide-line">
              {week.map((day) => (
                <li key={day.dayOfWeek} data-day={day.dayOfWeek} tabIndex={-1} className="px-1 py-2 outline-none">
                  <p className="text-[13px] font-semibold leading-[18px] text-ink-2">{DAY_LABELS[day.dayOfWeek]}</p>
                  {day.entries.length === 0 ? (
                    <p className="text-[13px] leading-[18px] text-ink-3">Rest</p>
                  ) : (
                    <ul className="mt-0.5 space-y-1">
                      {day.entries.map((entry, index) => (
                        <li key={`${refKey(entry)}-${index}`} className="flex items-start gap-1">
                          <div className="min-w-0 flex-1 py-1">
                            <p className={cn(ROW_LABEL, "truncate")}>{entry.name}</p>
                            <p className={META}>
                              About {minutesLabel(entry.minutes)}
                              {entry.reason ? ` · ${entry.reason}` : ""}
                            </p>
                          </div>
                          <IconButton
                            size="sm"
                            label={`Swap ${entry.name} on ${DAY_LABELS[day.dayOfWeek]}`}
                            icon={<ArrowLeftRight className="h-4 w-4" />}
                            data-swap={`${day.dayOfWeek}-${index}`}
                            onClick={() => {
                              weekScroll.current = topRef.current?.parentElement?.scrollTop ?? 0;
                              focusNext.current = sheetPanel;
                              setSwapping({ day: day.dayOfWeek, index });
                              setStep("swap");
                            }}
                          />
                          <IconButton
                            size="sm"
                            label={`Remove ${entry.name} from ${DAY_LABELS[day.dayOfWeek]}`}
                            icon={<X className="h-4 w-4" />}
                            onClick={() => removeEntry(day.dayOfWeek, index)}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </SuggestedCard>
          {hints.length > 0 && (
            <ul aria-label="Hints for this week" className="space-y-1.5 px-1">
              {hints.map((hint) => (
                <li key={hint.rule} className="text-[13px] leading-[18px] text-ink-2">
                  {hint.message}
                </li>
              ))}
            </ul>
          )}
          {sessionCount === 0 && <p className={cn(META, "px-1")}>Every session is removed. Change your answers to build again.</p>}
        </div>
      )}

      {step === "swap" && swapping && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={backToWeek}
            className="-ms-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-medium text-ink-2 transition-colors hover:text-ink cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Back to the week
          </button>
          {swapRoutines.length > 0 && <SwapList title="Your routines" entries={swapRoutines} onChoose={replaceEntry} />}
          <SwapList title="Coach sessions" entries={swapBlocks} onChoose={replaceEntry} />
        </div>
      )}
    </Sheet>
  );
}

function SwapList({ title, entries, onChoose }: { title: string; entries: WeekEntry[]; onChoose: (entry: WeekEntry) => void }) {
  return (
    <section aria-label={title}>
      <h3 className={cn(FIELD_LABEL, "px-1 pb-1")}>{title}</h3>
      {entries.length === 0 ? (
        <p className={cn(META, "px-1")}>Nothing else fits the longest session you chose.</p>
      ) : (
        <ul className="-mx-1 space-y-0.5">
          {entries.map((entry) => (
            <li key={refKey(entry)}>
              <button
                type="button"
                onClick={() => onChoose(entry)}
                className="flex min-h-13 w-full items-center gap-3 rounded-control px-3 py-2 text-start transition-colors hover:bg-elevated/60 cursor-pointer"
              >
                <span className="min-w-0 flex-1">
                  <span className={cn(ROW_LABEL, "block truncate")}>{entry.name}</span>
                  <span className={cn(META, "block")}>
                    About {minutesLabel(entry.minutes)}
                    {entry.kind === "cardio" && entry.facts.hardCardio ? " · hard" : ""}
                    {entry.facts.heavyLegs ? " · heavy legs" : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default CoachWeekSheet;
