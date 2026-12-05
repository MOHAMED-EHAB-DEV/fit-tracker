"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { LEDGER_ROW, MetricLine, PlainValue, RowBar } from "@/components/dashboard/FuelLedger";
import { cn } from "@/lib/utils";
import { useLiveToday } from "@/components/habits/useLiveToday";
import { useNativeStepTracker } from "@/hooks/useNativeStepTracker";
import { api, errorMessage } from "@/lib/client/api";
import { MAX_DAILY_STEPS } from "@/lib/validation/steps";
import { useSheetParam } from "@/hooks/useSheetParam";

export interface StepsCellProps {
  storedSteps: number;
  goal: number | null;
  todayStr: string;
  timeZone: string;
}

/**
 * The Steps row of the Today ledger. In the Android app the phone's pedometer
 * counts and a tap refreshes it; on the web a tap opens a sheet to enter the
 * day's total.
 */
export function StepsCell({ storedSteps, goal, todayStr, timeZone }: StepsCellProps) {
  const router = useRouter();
  const { toast } = useToast();
  const liveToday = useLiveToday(todayStr, timeZone);
  const { isNative, steps: liveSteps, isSyncing, syncNow } = useNativeStepTracker(storedSteps);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [draft, setDraft] = useState<number | null>(storedSteps || null);
  const [isSaving, setIsSaving] = useState(false);
  // The guide's "Log your steps" link ("/dashboard?sheet=steps"); the Android app counts steps itself.
  useSheetParam(
    "steps",
    () => {
      setDraft(storedSteps || null);
      setIsSheetOpen(true);
    },
    !isNative
  );

  // Live pedometer steps belong to the device's current day; never mix them into yesterday's numbers.
  const steps = liveToday !== todayStr ? storedSteps : Math.max(storedSteps, liveSteps);
  const hasGoal = goal !== null && goal > 0;

  const save = async () => {
    if (draft === null) return;
    setIsSaving(true);
    try {
      await api("/api/steps/sync", { method: "POST", body: { steps: Math.round(draft), source: "manual" } });
      setIsSheetOpen(false);
      toast("Steps saved", "success");
      router.refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isNative) {
            syncNow();
            return;
          }
          setDraft(storedSteps || null);
          setIsSheetOpen(true);
        }}
        disabled={isNative && isSyncing}
        aria-label={
          isNative
            ? `Steps ${steps.toLocaleString()}${hasGoal ? ` of ${goal.toLocaleString()}` : ""}. Refresh from the pedometer`
            : `Steps ${steps.toLocaleString()}${hasGoal ? ` of ${goal.toLocaleString()}` : ""}. Enter today's steps`
        }
        className={cn(LEDGER_ROW, "text-start transition-colors hover:bg-elevated/60 cursor-pointer disabled:cursor-wait")}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <MetricLine
            label="Steps"
            value={<PlainValue value={steps.toLocaleString()} goal={hasGoal ? goal.toLocaleString() : undefined} />}
          />
          <RowBar value={steps} max={hasGoal ? goal : null} />
        </span>
        {isNative ? (
          <RefreshCw className={cn("h-4 w-4 shrink-0 text-ink-3", isSyncing && "animate-spin")} aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
        )}
      </button>

      {!isNative && (
        <Sheet
          isOpen={isSheetOpen}
          onClose={() => setIsSheetOpen(false)}
          title="Steps today"
          description="Enter today's total from your watch or phone. It replaces the number stored for today."
          size="sm"
          footer={
            <>
              <Button variant="secondary" size="xl" className="text-section" onClick={() => setIsSheetOpen(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button size="xl" onClick={() => void save()} isLoading={isSaving} disabled={draft === null}>
                Save
              </Button>
            </>
          }
        >
          <NumberField
            label="Steps today"
            value={draft}
            onChange={setDraft}
            min={0}
            max={MAX_DAILY_STEPS}
            step={500}
          />
        </Sheet>
      )}
    </>
  );
}

export default StepsCell;
