import React from "react";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { META, METRIC_ROW, NUMBER, PlainValue, ROW_LABEL } from "@/components/ui/Metric";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Surface } from "@/components/ui/Surface";
import { fromKg, type WeightUnit } from "@/lib/fitness/units";
import { formatDurationShort } from "@/lib/workouts/calc";
import { PR_KIND_LABELS, describeSetWithUnit, pluralize, relativeInstantLabel } from "@/lib/workouts/format";
import { MUSCLE_GROUP_LABELS, type MuscleGroup } from "@/lib/workouts/taxonomy";
import type { RecentPrSet } from "@/lib/workouts/records";
import { cn } from "@/lib/utils";

export interface WeekInsightsProps {
  /** Logged working sets per muscle group this week. */
  setsByMuscleGroup: Record<string, number>;
  volumeKg: number;
  /** Seconds and metres of cardio this week (0 without cardio). */
  cardioSec?: number;
  distanceM?: number;
  workoutCount: number;
  recentRecords: RecentPrSet[];
  unit: WeightUnit;
  today: string;
  timezone: string;
}

/** This week's training (workouts, sets per muscle group, volume) and the latest records. */
export function WeekInsights({
  setsByMuscleGroup,
  volumeKg,
  cardioSec = 0,
  distanceM = 0,
  workoutCount,
  recentRecords,
  unit,
  today,
  timezone,
}: WeekInsightsProps) {
  const groups = Object.entries(setsByMuscleGroup)
    .filter(([, sets]) => sets > 0)
    .sort((a, b) => b[1] - a[1]);
  const mostSets = groups.length > 0 ? groups[0][1] : 0;
  const totalSets = groups.reduce((sum, [, sets]) => sum + sets, 0);
  // The same number formatVolume shows, split so only the number is mono.
  const volume = Math.round(fromKg(volumeKg || 0, unit, 0)).toLocaleString("en-US");

  return (
    <div className="space-y-3">
      <Surface as="section" aria-labelledby="week-insights-title" padded={false} className="divide-y divide-line overflow-hidden">
        <div className="flex min-h-13 items-center justify-between gap-3 px-4 py-1.5">
          <h2 id="week-insights-title" className="text-section font-semibold text-ink">
            This week
          </h2>
          {workoutCount === 0 && <span className={META}>No workouts yet</span>}
        </div>
        {/* A week without workouts is the one line above: no rows of zeros. */}
        {workoutCount > 0 && (
          <>
            <dl className="divide-y divide-line">
              <Row label="Workouts" value={<PlainValue value={workoutCount} />} />
              <Row label="Sets" value={<PlainValue value={totalSets} />} />
              {/* A week with cardio drops a zero volume and adds its time and distance; a gym week is unchanged. */}
              {(cardioSec === 0 || volumeKg > 0) && <Row label="Volume" value={<PlainValue value={volume} unit={unit} />} />}
              {cardioSec > 0 && <Row label="Cardio" value={<PlainValue value={formatDurationShort(cardioSec)} />} />}
              {distanceM > 0 && (
                <Row label="Distance" value={<PlainValue value={(distanceM / 1000).toFixed(distanceM < 10_000 ? 2 : 1)} unit="km" />} />
              )}
            </dl>
            <div className="px-4 pt-3 pb-4">
              <h3 className={cn(META, "mb-2.5 font-medium")}>Sets per muscle group</h3>
              {groups.length === 0 ? (
                <p className={META}>Finish a workout to see how your sets are spread.</p>
              ) : (
                <ul className="space-y-2.5">
                  {groups.map(([group, sets]) => (
                    <li key={group} className="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-3">
                      <span className={cn(ROW_LABEL, "truncate")}>{MUSCLE_GROUP_LABELS[group as MuscleGroup] || group}</span>
                      <span className="relative h-1 overflow-hidden rounded-[2px] bg-elevated" aria-hidden="true">
                        <span
                          className="block h-full rounded-[2px] bg-ink"
                          style={{ width: `${Math.max(4, Math.round((sets / mostSets) * 100))}%` }}
                        />
                      </span>
                      <span className={cn(NUMBER, "text-end text-section font-medium text-ink")}>
                        {sets}
                        <span className="sr-only"> {sets === 1 ? "set" : "sets"}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </Surface>

      <section aria-labelledby="recent-records-title" className="space-y-2">
        <SectionHeader
          id="recent-records-title"
          size="md"
          title={
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-warn" aria-hidden="true" />
              Latest records
            </span>
          }
          meta={recentRecords.length > 0 ? pluralize(recentRecords.length, "record") : undefined}
        />
        {recentRecords.length === 0 ? (
          <p className={cn(META, "px-0.5")}>
            Records appear here when you beat your best weight, reps or estimated max on an exercise.
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {recentRecords.map((record, index) => (
              <li key={`${record.sessionId}-${record.exerciseId}-${index}`}>
                <Link
                  href={`/workouts/history/${record.sessionId}`}
                  className="flex min-h-13 items-center gap-3 px-4 py-1.5 transition-colors hover:bg-elevated/60"
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn(ROW_LABEL, "block truncate")}>{record.exerciseName}</span>
                    <span className={cn(META, "block truncate")}>
                      {record.kinds.map((kind) => PR_KIND_LABELS[kind]).join(", ")} ·{" "}
                      {relativeInstantLabel(record.achievedAt, today, timezone)}
                    </span>
                  </span>
                  <span className={cn(NUMBER, "shrink-0 text-section font-medium text-warn")}>
                    {describeSetWithUnit(record, record.unit)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** One metric of the week: label left, value right (a term and its value in the list). */
function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className={METRIC_ROW}>
      <dt className={cn(ROW_LABEL, "truncate")}>{label}</dt>
      <dd className="shrink-0">{value}</dd>
    </div>
  );
}

export default WeekInsights;
