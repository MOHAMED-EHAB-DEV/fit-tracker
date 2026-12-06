"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { HINT, META, METRIC_ROW, PlainValue, QUIET_ACTION, ROW_LABEL } from "@/components/ui/Metric";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { TRACK_FILE_ACCEPT, readChosenTrackFile, trackFileMessage } from "@/components/workout/cardio/track-file";
import { api, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { cn } from "@/lib/utils";
import type { SeriesValues, TrackGrid } from "@/lib/tracks/types";

export interface AddHeartRateSheetProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  /** The recorded workout's own grid: the file's heart rate is placed on it. */
  grid: TrackGrid;
}

interface HeartRate {
  fileName: string;
  hr: SeriesValues;
  avgHr: number;
  maxHr: number;
  /** Share of the workout the file covers, 0 to 1. */
  coverage: number;
}

/**
 * "Add heart rate from a file", for a workout recorded without heart rate
 * (a GPS ride while a watch measured the pulse). The watch's file is read on
 * this device; only its heart rate inside the workout's time is sent, placed
 * on the workout's own grid. The route and the distance stay as recorded.
 */
export function AddHeartRateSheet({ isOpen, onClose, sessionId, grid }: AddHeartRateSheetProps) {
  const router = useRouter();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [heartRate, setHeartRate] = useState<HeartRate | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const readToken = useRef(0);

  const reset = () => {
    readToken.current += 1;
    setHeartRate(null);
    setIsReading(false);
    setError(null);
  };
  const close = () => {
    if (isSaving) return;
    onClose();
    reset();
  };

  const read = async (file: File) => {
    const token = ++readToken.current;
    setHeartRate(null);
    setError(null);
    setIsReading(true);
    try {
      const parsed = await readChosenTrackFile(file);
      const { heartRateOnGrid } = await import("@/lib/tracks/reduce");
      const found = heartRateOnGrid(parsed.samples, grid);
      if (token !== readToken.current) return;
      if (!parsed.samples.some((sample) => sample.hr !== undefined)) {
        setError("This file has no heart rate.");
      } else if (found.avgHr === null || found.maxHr === null || found.covered === 0) {
        setError("This file's heart rate is from another time. Choose the file of this workout.");
      } else if (found.covered * 2 < grid.count) {
        setError("The file covers less than half of this workout. Choose the file of this workout.");
      } else {
        setHeartRate({ fileName: file.name, hr: found.hr, avgHr: found.avgHr, maxHr: found.maxHr, coverage: found.covered / grid.count });
      }
    } catch (err) {
      if (token === readToken.current) setError(trackFileMessage(err));
    } finally {
      if (token === readToken.current) setIsReading(false);
    }
  };

  const save = async () => {
    if (!heartRate || isSaving) return;
    setIsSaving(true);
    setError(null);
    try {
      await api(`/api/sessions/${sessionId}/heart-rate`, {
        method: "POST",
        body: { hr: heartRate.hr, avgHr: heartRate.avgHr, maxHr: heartRate.maxHr },
      });
      markDashboardStale();
      onClose();
      reset();
      toast("Heart rate added", "success");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "The heart rate could not be saved. Check your connection and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const chooseFile = () => inputRef.current?.click();

  return (
    <Sheet
      isOpen={isOpen}
      onClose={close}
      title="Add heart rate from a file"
      description="The file of this workout from the watch you wore."
      size="sm"
      footer={
        heartRate ? (
          <Button size="xl" fullWidth isLoading={isSaving} onClick={() => void save()}>
            Add heart rate
          </Button>
        ) : (
          <Button size="xl" fullWidth isLoading={isReading} onClick={chooseFile}>
            Choose a file
          </Button>
        )
      }
    >
      <input
        ref={inputRef}
        type="file"
        accept={TRACK_FILE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void read(file);
        }}
      />

      {!heartRate && (
        <div className="space-y-2">
          <p className={META}>Only the heart rate is used. The route and the distance stay as they were recorded.</p>
          <p className={HINT}>The file is read on this device and is not uploaded.</p>
          {isReading && <p className={META}>Reading the file…</p>}
        </div>
      )}

      {heartRate && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className={cn(META, "min-w-0 truncate")}>{heartRate.fileName}</p>
            <button type="button" onClick={chooseFile} disabled={isSaving} className={cn(QUIET_ACTION, "-me-1 shrink-0")}>
              Choose another file
            </button>
          </div>
          <dl className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            <Row label="Average heart rate" value={<PlainValue value={heartRate.avgHr} unit="bpm" />} />
            <Row label="Maximum heart rate" value={<PlainValue value={heartRate.maxHr} unit="bpm" />} />
            <Row label="Covers" value={<PlainValue value={`${Math.round(heartRate.coverage * 100)}%`} unit="of the workout" />} />
          </dl>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-control border border-line bg-surface px-3 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
    </Sheet>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={METRIC_ROW}>
      <dt className={cn(ROW_LABEL, "truncate")}>{label}</dt>
      <dd className="shrink-0">{value}</dd>
    </div>
  );
}

export default AddHeartRateSheet;
