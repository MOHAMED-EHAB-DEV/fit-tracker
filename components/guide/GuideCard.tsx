"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ProgressTrack } from "@/components/ui/ProgressTrack";
import { Surface } from "@/components/ui/Surface";
import { META, ROW_LABEL } from "@/components/ui/Metric";
import { GuideSheet, useGuideActions } from "@/components/guide/GuideSheet";
import { useSheetParam } from "@/hooks/useSheetParam";
import { useIsNativeApp } from "@/hooks/useIsNativeApp";
import { GUIDE_SHEET, guideStepCopy, showGuideCard } from "@/lib/guide/links";
import { getGuideStep, type GuideState } from "@/lib/guide/steps";
import { cn } from "@/lib/utils";

export interface GuideCardProps {
  /** Evaluated on the server for this request. */
  initial: GuideState;
  /** One row instead of the full card (a workout is planned or in progress and keeps the only ink button). */
  compact: boolean;
}

/**
 * The getting-started guide on Today: a card with the next step and one ink
 * button (or one row while a workout is planned or running), and the guide
 * sheet, which "?sheet=guide" (the Guide entry in the profile menu) also opens
 * when the card is gone.
 */
export function GuideCard({ initial, compact }: GuideCardProps) {
  const router = useRouter();
  const isNative = useIsNativeApp();
  const [guide, setGuide] = useState(initial);
  const [seen, setSeen] = useState(initial);
  // Fresh server state (router.refresh after logging something) replaces the local copy.
  if (initial !== seen) {
    setSeen(initial);
    setGuide(initial);
  }
  const [isOpen, setIsOpen] = useState(false);
  const actions = useGuideActions({ setGuide, onNavigate: () => setIsOpen(false), isNative, router });

  useSheetParam(GUIDE_SHEET, () => setIsOpen(true));

  const next = guide.next ? getGuideStep(guide.next) : null;
  const copy = next ? guideStepCopy(next, isNative) : null;
  const progress = `${guide.done} of ${guide.total}`;

  let card: React.ReactNode = null;
  if (showGuideCard(guide) && next && copy) {
    card = compact ? (
      <Surface as="section" aria-label="Getting started" padded={false}>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-haspopup="dialog"
          className="flex min-h-15 w-full items-center justify-between gap-3 rounded-card px-4 py-2.5 text-start transition-colors hover:bg-elevated/60 cursor-pointer"
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className={ROW_LABEL}>Getting started</span>
            <span className={cn(META, "truncate")}>
              {progress} · Next: {copy.title}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
        </button>
      </Surface>
    ) : (
      <Surface as="section" aria-label="Getting started" className="flex flex-col gap-3.5">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] leading-[18px] font-medium text-ink-2">Getting started</span>
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              aria-haspopup="dialog"
              className={cn(META, "-my-3 inline-flex min-h-11 items-center px-1 -me-1 transition-colors hover:text-ink cursor-pointer")}
            >
              {progress} done · See all
            </button>
          </div>
          <ProgressTrack value={guide.done} max={guide.total} ticks={false} label={`Getting started: ${progress} steps done`} />
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-ink">{copy.title}</h2>
          {copy.summary && <p className="text-sm text-ink-2">{copy.summary}</p>}
        </div>
        <Button size="xl" fullWidth onClick={() => actions.go(next)}>
          {copy.buttonLabel}
        </Button>
      </Surface>
    );
  }

  return (
    <>
      {card}
      <GuideSheet isOpen={isOpen} onClose={() => setIsOpen(false)} guide={guide} actions={actions} isNative={isNative} />
    </>
  );
}

export default GuideCard;
