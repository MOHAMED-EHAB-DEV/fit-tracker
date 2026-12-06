"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { HINT, META, METRIC_ROW, PlainValue, QUIET_ACTION, ROW_LABEL } from "@/components/ui/Metric";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { EffortPicker } from "@/components/workout/cardio/EffortPicker";
import { newRequestId } from "@/components/workout/cardio/request-id";
import { TRACK_FILE_ACCEPT, readChosenTrackFile, trackFileMessage } from "@/components/workout/cardio/track-file";
import { useUser } from "@/context/UserContext";
import { ApiError, api, errorMessage } from "@/lib/client/api";
import { markDashboardStale } from "@/lib/dashboard/stale";
import { formatDateString, formatTimeInZone, localDateString } from "@/lib/time";
import { formatDurationShort } from "@/lib/workouts/calc";
import { activityOf, type ActivityKey } from "@/lib/workouts/activities";
import { cn } from "@/lib/utils";
import type { ReducedTrack, TrackFormat } from "@/lib/tracks/types";
import type { SessionDTO } from "@/lib/workouts/types";

export interface ImportFileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** The activities that can be logged (an activity an admin archived is left out). */
  activities: ActivityKey[];
}

/** A file read and reduced in the browser: only this is uploaded, never the file. */
interface Reading {
  fileName: string;
  format: TrackFormat;
  track: ReducedTrack;
}

/** The workout the server says the file matches (409). */
interface Duplicate {
  id: string;
  name: string;
  startedAt: string;
}

function duplicateOf(details: Record<string, unknown> | undefined): Duplicate | null {
  const found = details?.duplicate as Partial<Duplicate> | undefined;
  if (!found || typeof found.id !== "string" || typeof found.name !== "string" || typeof found.startedAt !== "string") return null;
  return { id: found.id, name: found.name, startedAt: found.startedAt };
}

/** "Mon, Dec 1 · 7:05 AM" in the user's time zone. */
function startLabel(instant: Date, timezone: string): string {
  return `${formatDateString(localDateString(instant, timezone), { weekday: "short", month: "short", day: "numeric" })} · ${formatTimeInZone(instant, timezone)}`;
}

const km = (metres: number) => (metres / 1000).toFixed(metres < 10_000 ? 2 : 1);

/**
 * "Import a file": a FIT, TCX or GPX file from a watch is read and reduced on
 * this device (lib/tracks), shown as a preview, and saved as a cardio workout
 * with its route and charts. The file itself is never uploaded. A workout
 * already in the history at the same time is pointed out before a second one
 * is made.
 */
export function ImportFileSheet({ isOpen, onClose, activities }: ImportFileSheetProps) {
  const router = useRouter();
  const { toast } = useToast();
  const { timezone } = useUser();
  const inputRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [activity, setActivity] = useState<ActivityKey | null>(null);
  const [effort, setEffort] = useState<number | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  // One id per file and set of choices, so a retry after a lost answer cannot import twice.
  const requestId = useRef<string | null>(null);
  // A file read after the sheet closed, or after another file was chosen, is ignored.
  const readToken = useRef(0);

  const reset = () => {
    readToken.current += 1;
    requestId.current = null;
    setReading(null);
    setActivity(null);
    setEffort(null);
    setIsReading(false);
    setError(null);
    setDuplicate(null);
  };
  const close = () => {
    if (isSaving) return;
    onClose();
    reset();
  };

  const read = async (file: File) => {
    const token = ++readToken.current;
    requestId.current = null;
    setReading(null);
    setDuplicate(null);
    setError(null);
    setIsReading(true);
    try {
      const parsed = await readChosenTrackFile(file);
      const { reduceTrack, suggestActivity } = await import("@/lib/tracks/reduce");
      const track = reduceTrack(parsed.samples);
      if (token !== readToken.current) return;
      const suggested = suggestActivity(parsed, track);
      setReading({ fileName: file.name, format: parsed.format, track });
      setActivity(activities.includes(suggested) ? suggested : activities.includes("other") ? "other" : (activities[0] ?? null));
      setEffort(null);
    } catch (err) {
      if (token === readToken.current) setError(trackFileMessage(err));
    } finally {
      if (token === readToken.current) setIsReading(false);
    }
  };

  const save = async () => {
    if (!reading || !activity || isSaving) return;
    const { totals } = reading.track;
    const asksEffort = totals.avgHr === null && totals.avgPowerW === null;
    setIsSaving(true);
    setError(null);
    requestId.current ??= newRequestId();
    try {
      const data = await api<{ session: SessionDTO }>("/api/sessions/import", {
        method: "POST",
        body: {
          requestId: requestId.current,
          activity,
          format: reading.format,
          ...(duplicate ? { force: true } : {}),
          ...(asksEffort ? { effort } : {}),
          track: reading.track,
        },
      });
      markDashboardStale();
      onClose();
      reset();
      toast(`${activityOf(activity)?.label ?? "Cardio"} imported`, "success");
      router.push(`/workouts/history/${data.session.id}`);
    } catch (err) {
      const found = err instanceof ApiError && err.status === 409 ? duplicateOf(err.details) : null;
      if (found) setDuplicate(found);
      else setError(errorMessage(err, "The workout could not be imported. Check your connection and try again."));
    } finally {
      setIsSaving(false);
    }
  };

  const chooseFile = () => inputRef.current?.click();
  const totals = reading?.track.totals ?? null;
  const asksEffort = totals !== null && totals.avgHr === null && totals.avgPowerW === null;

  return (
    <Sheet
      isOpen={isOpen}
      onClose={close}
      title="Import a file"
      description="A ride, run or walk from your watch: a FIT, TCX or GPX file."
      footer={
        reading ? (
          <Button size="xl" fullWidth isLoading={isSaving} disabled={!activity} onClick={() => void save()}>
            {duplicate ? "Import anyway" : "Import"}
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
          // Cleared so choosing the same file again reads it again.
          event.target.value = "";
          if (file) void read(file);
        }}
      />

      {!reading && (
        <div className="space-y-2">
          <p className={META}>
            Export the workout from your watch&apos;s app or website (Garmin Connect, Polar Flow, COROS, Suunto or Strava), then
            choose the file here.
          </p>
          <p className={HINT}>
            The file is read on this device and is not uploaded. Only the totals, a simplified route and the charts are saved.
          </p>
          {isReading && <p className={META}>Reading the file…</p>}
        </div>
      )}

      {reading && totals && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className={cn(META, "min-w-0 truncate")}>{reading.fileName}</p>
            <button type="button" onClick={chooseFile} disabled={isSaving} className={cn(QUIET_ACTION, "-me-1 shrink-0")}>
              Choose another file
            </button>
          </div>

          <Select
            label="Activity"
            options={activities.map((key) => ({ value: key, label: activityOf(key)?.label ?? key }))}
            value={activity}
            onChange={(value) => {
              setActivity(value);
              requestId.current = null;
            }}
            disabled={isSaving}
          />

          <dl className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            <Row label="Started" value={<span className="text-sm text-ink">{startLabel(new Date(reading.track.grid.startMs), timezone)}</span>} />
            <Row label="Time" value={<PlainValue value={formatDurationShort(totals.durationSec)} />} />
            {totals.movingSec > 0 && Math.abs(totals.durationSec - totals.movingSec) >= 60 && (
              <Row label="Moving time" value={<PlainValue value={formatDurationShort(totals.movingSec)} />} />
            )}
            {totals.distanceM > 0 && <Row label="Distance" value={<PlainValue value={km(totals.distanceM)} unit="km" />} />}
            {totals.avgSpeedKmh !== null && <Row label="Average speed" value={<PlainValue value={totals.avgSpeedKmh.toFixed(1)} unit="km/h" />} />}
            {totals.maxSpeedKmh !== null && <Row label="Top speed" value={<PlainValue value={totals.maxSpeedKmh.toFixed(1)} unit="km/h" />} />}
            {totals.elevationGainM !== null && (
              <Row label="Climb" value={<PlainValue value={totals.elevationGainM.toLocaleString("en-US")} unit="m" />} />
            )}
            {totals.avgHr !== null && <Row label="Average heart rate" value={<PlainValue value={totals.avgHr} unit="bpm" />} />}
            {totals.maxHr !== null && <Row label="Maximum heart rate" value={<PlainValue value={totals.maxHr} unit="bpm" />} />}
            {totals.avgPowerW !== null && <Row label="Average power" value={<PlainValue value={totals.avgPowerW} unit="W" />} />}
          </dl>

          {asksEffort && (
            <EffortPicker
              value={effort}
              onChange={(value) => {
                setEffort(value);
                requestId.current = null;
              }}
              disabled={isSaving}
            />
          )}

          {duplicate && (
            <div role="status" className="rounded-control border border-line bg-surface px-3 py-2.5 text-sm leading-5 text-ink-2">
              <p className="font-medium text-ink">Already in your history</p>
              <p className="mt-0.5">
                {duplicate.name} · {startLabel(new Date(duplicate.startedAt), timezone)}.{" "}
                <Link href={`/workouts/history/${duplicate.id}`} onClick={close} className="font-medium text-ink underline underline-offset-2">
                  View it
                </Link>
              </p>
              <p className="mt-0.5">Import anyway adds it a second time.</p>
            </div>
          )}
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

export default ImportFileSheet;
