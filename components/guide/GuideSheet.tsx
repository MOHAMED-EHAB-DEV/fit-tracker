"use client";

import React, { useState } from "react";
import type { useRouter } from "next/navigation";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ProgressTrack } from "@/components/ui/ProgressTrack";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { HINT, META, QUIET_ACTION, ROW_LABEL } from "@/components/ui/Metric";
import { api, errorMessage } from "@/lib/client/api";
import { groupProgress, guideStepCopy, guideStepHref, initialOpenGroup, isExternalGuideLink } from "@/lib/guide/links";
import {
  GUIDE_GROUPS,
  GUIDE_STEPS,
  getGuideStep,
  type GuideState,
  type GuideStepDefinition,
  type GuideStepId,
} from "@/lib/guide/steps";
import { cn } from "@/lib/utils";

type Router = ReturnType<typeof useRouter>;

export interface GuideActions {
  /** Opens the step's screen (or the releases page). */
  go: (step: GuideStepDefinition) => void;
  skip: (id: GuideStepId) => Promise<boolean>;
  unskip: (id: GuideStepId) => Promise<boolean>;
  setHidden: (hidden: boolean) => Promise<boolean>;
  busy: boolean;
}

/** The guide's server actions (PATCH /api/guide), keeping the local state in step with the answer. */
export function useGuideActions({
  setGuide,
  onNavigate,
  isNative,
  router,
}: {
  setGuide: (guide: GuideState) => void;
  onNavigate: () => void;
  isNative: boolean;
  router: Router;
}): GuideActions {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const patch = async (body: Record<string, unknown>, failure: string): Promise<boolean> => {
    setBusy(true);
    try {
      const data = await api<{ guide: GuideState }>("/api/guide", { method: "PATCH", body });
      setGuide(data.guide);
      router.refresh();
      return true;
    } catch (err) {
      toast(errorMessage(err, failure), "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const go = (step: GuideStepDefinition) => {
    const href = guideStepHref(step, isNative);
    onNavigate();
    if (isExternalGuideLink(step, isNative)) {
      window.open(href, "_blank", "noopener,noreferrer");
    } else {
      router.push(href);
    }
    // The Android step is a visit that happens when its link is used.
    if (step.id === "android") {
      void api("/api/guide", { method: "PATCH", body: { visit: "android" } }).catch(() => undefined);
    }
  };

  return {
    go,
    skip: (id) => patch({ skip: id }, "The step could not be skipped."),
    unskip: (id) => patch({ unskip: id }, "The step could not be reopened."),
    setHidden: (hidden) => patch({ hidden }, hidden ? "The guide could not be hidden." : "The guide could not be shown."),
    busy,
  };
}

export interface GuideSheetProps {
  isOpen: boolean;
  onClose: () => void;
  guide: GuideState;
  actions: GuideActions;
  isNative: boolean;
}

const AI_HINT = "It uses the shared AI quota unless you add your own key in Settings.";

function hintFor(step: GuideStepDefinition): string | null {
  if (step.id === "bodyfat") return `An estimate, not a measurement. ${AI_HINT}`;
  return step.ai ? AI_HINT : null;
}

/**
 * The guide sheet: every step in groups (one group open at a time) and, for
 * one step, what it is and how to do it, with one button to its screen and
 * "Skip this step". Uses the shared Sheet as it is.
 */
export function GuideSheet({ isOpen, onClose, guide, actions, isNative }: GuideSheetProps) {
  const [stepId, setStepId] = useState<GuideStepId | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(() => initialOpenGroup(guide));
  const [wasOpen, setWasOpen] = useState(isOpen);
  // Each time the sheet opens it starts on the list, at the first group with an open step.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setStepId(null);
      setOpenGroup(initialOpenGroup(guide));
    }
  }

  const status = (id: GuideStepId) => guide.steps.find((step) => step.id === id)?.status ?? "open";
  const progress = `${guide.done} of ${guide.total} done`;

  let title: React.ReactNode;
  let description: React.ReactNode = undefined;
  let footer: React.ReactNode;
  let body: React.ReactNode;

  if (stepId) {
    const step = getGuideStep(stepId);
    const copy = guideStepCopy(step, isNative);
    const hint = hintFor(step);
    const current = status(stepId);
    title = copy.title;
    footer = (
          <div className="flex w-full flex-col gap-1">
            <Button size="xl" fullWidth onClick={() => actions.go(step)}>
              {copy.buttonLabel}
            </Button>
            {current === "open" && (
              <button
                type="button"
                disabled={actions.busy}
                onClick={() => void actions.skip(stepId).then((ok) => ok && setStepId(null))}
                className={cn(QUIET_ACTION, "w-full")}
              >
                Skip this step
              </button>
            )}
            {current === "skipped" && (
              <button
                type="button"
                disabled={actions.busy}
                onClick={() => void actions.unskip(stepId)}
                className={cn(QUIET_ACTION, "w-full")}
              >
                Bring this step back
              </button>
            )}
          </div>
    );
    body = (
        <div className="flex flex-col gap-3">
          <button type="button" onClick={() => setStepId(null)} className={cn(QUIET_ACTION, "-ms-1 self-start")}>
            <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            All steps
          </button>
          <div className="flex flex-col gap-1">
            <span className="text-[13px] leading-[18px] font-medium text-ink-2">
              {step.group}
              {current === "skipped" ? " · Skipped" : current === "done" ? " · Done" : ""}
            </span>
            {copy.summary && <p className="text-sm text-ink-2">{copy.summary}</p>}
          </div>
          {copy.how.length > 0 && (
            <ol className="flex flex-col gap-1.5 rounded-control border border-line bg-elevated px-3.5 py-3">
              {copy.how.map((line, index) => (
                <li key={line} className="flex gap-2.5 text-sm text-ink">
                  <span className="w-2.5 shrink-0 font-mono text-[13px] text-ink-3" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>
          )}
          {hint && <p className={HINT}>{hint}</p>}
        </div>
    );
  } else {
    title = "Getting started";
    description = progress;
    footer = (
        <button
          type="button"
          disabled={actions.busy}
          onClick={() => void actions.setHidden(!guide.hidden).then((ok) => ok && !guide.hidden && onClose())}
          className={cn(QUIET_ACTION, "w-full")}
        >
          {guide.hidden ? "Show the guide on Today" : "Hide the guide"}
        </button>
    );
    body = (
      <div className="flex flex-col gap-2">
        <ProgressTrack value={guide.done} max={guide.total} ticks={false} label={`Getting started: ${progress}`} />
        <div className="flex flex-col">
          {GUIDE_GROUPS.map((group) => {
            const counts = groupProgress(guide, group);
            const expanded = openGroup === group;
            const groupId = `guide-group-${group.replace(/\s+/g, "-").toLowerCase()}`;
            return (
              <div key={group} className="border-t border-line first:border-t-0">
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={groupId}
                  onClick={() => setOpenGroup(expanded ? null : group)}
                  className="flex min-h-12 w-full items-center gap-2.5 text-start cursor-pointer"
                >
                  <span className="flex-1 text-section font-semibold text-ink">{group}</span>
                  <span className={META}>
                    {counts.done} of {counts.total}
                  </span>
                  {expanded ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
                  )}
                </button>
                {expanded && (
                  <ul id={groupId} className="flex flex-col pb-1.5">
                    {GUIDE_STEPS.filter((step) => step.group === group).map((step) => {
                      const state = status(step.id);
                      const isNext = guide.next === step.id;
                      const title = guideStepCopy(step, isNative).title;
                      const dot = (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "grid h-6 w-6 shrink-0 place-items-center rounded-full border-[1.5px]",
                            state === "done"
                              ? "border-ink bg-ink text-ink-inverse"
                              : isNext
                                ? "border-accent"
                                : state === "skipped"
                                  ? "border-dashed border-line-strong"
                                  : "border-line-strong"
                          )}
                        >
                          {state === "done" && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                        </span>
                      );
                      if (state === "done") {
                        return (
                          <li key={step.id} className="flex min-h-11 items-center gap-3">
                            {dot}
                            <span className={cn(ROW_LABEL, "flex-1 text-ink-2")}>{title}</span>
                            <span className="sr-only">Done</span>
                          </li>
                        );
                      }
                      return (
                        <li key={step.id}>
                          <button
                            type="button"
                            onClick={() => setStepId(step.id)}
                            className="flex min-h-11 w-full items-center gap-3 text-start cursor-pointer"
                          >
                            {dot}
                            <span className={cn(ROW_LABEL, "flex-1")}>{title}</span>
                            {state === "skipped" ? (
                              <span className={META}>Skipped</span>
                            ) : isNext ? (
                              <span className="inline-flex h-9 shrink-0 items-center rounded-control border border-line bg-elevated px-3 text-sm font-medium text-ink">
                                Start
                              </span>
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title={title} description={description} size="sm" footer={footer}>
      {body}
    </Sheet>
  );
}

export default GuideSheet;
