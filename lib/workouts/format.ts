/**
 * Display helpers for the workout screens. No React and no server-only
 * imports, so server components, client components and tests can all use it.
 */
import { daysBetween, formatDateString, localDateString } from "@/lib/time";
import { MUSCLE_GROUP_LABELS, type MuscleGroup, type SetType, type TrackingType } from "@/lib/workouts/taxonomy";
import type { PrKind, RoutineSetDTO } from "@/lib/workouts/types";
import { formatWeight, fromKg, type WeightUnit } from "@/lib/fitness/units";
import { formatDuration, formatDurationShort } from "@/lib/workouts/calc";

/** What each kind of personal record is called on screen. */
export const PR_KIND_LABELS: Record<PrKind, string> = {
  e1rm: "Best estimated max",
  weight: "Heaviest weight",
  volume: "Best set",
  reps: "Most reps",
  duration: "Longest time",
  distance: "Longest distance",
};

/**
 * The number shown on each set: its position among sets of its kind
 * (warm-ups are counted separately from the other sets).
 */
export function setOrdinals(sets: ReadonlyArray<{ type: SetType }>): number[] {
  let warmups = 0;
  let others = 0;
  return sets.map((set) => (set.type === "warmup" ? (warmups += 1) : (others += 1)));
}

/** "80 × 8", "12 reps", "1:30" or "5.00 km · 25:00" for a logged set. */
export function describeSet(
  set: { weightKg: number | null; reps: number | null; durationSec: number | null; distanceM: number | null },
  unit: WeightUnit
): string {
  if (set.durationSec && !set.reps) {
    return set.distanceM
      ? `${(set.distanceM / 1000).toFixed(2)} km · ${formatDuration(set.durationSec)}`
      : formatDuration(set.durationSec);
  }
  if (set.distanceM && !set.reps) return `${(set.distanceM / 1000).toFixed(2)} km`;
  if (set.weightKg && set.weightKg > 0) return `${formatWeight(set.weightKg, unit, false)} × ${set.reps ?? 0}`;
  return `${set.reps ?? 0} reps`;
}

/** The same, with the unit spelled out: "80 kg × 8". */
export function describeSetWithUnit(
  set: { weightKg: number | null; reps: number | null; durationSec: number | null; distanceM: number | null },
  unit: WeightUnit
): string {
  if (set.weightKg && set.weightKg > 0 && set.reps) return `${formatWeight(set.weightKg, unit)} × ${set.reps}`;
  return describeSet(set, unit);
}

/** "Today", "Yesterday", "3 days ago", otherwise a short date. */
export function relativeDayLabel(dateString: string, today: string): string {
  const days = daysBetween(dateString, today);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  const sameYear = dateString.slice(0, 4) === today.slice(0, 4);
  return formatDateString(dateString, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** The same label for an instant, in the user's time zone. */
export function relativeInstantLabel(iso: string | null, today: string, timezone: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return relativeDayLabel(localDateString(date, timezone), today);
}

/** "Chest, Shoulders, Arms" from a list of muscle groups. */
export function muscleGroupSummary(groups: MuscleGroup[], max: number = 3): string {
  const labels = groups.filter((group) => group !== "other").map((group) => MUSCLE_GROUP_LABELS[group]);
  if (labels.length === 0) return "";
  return labels.length > max ? `${labels.slice(0, max).join(", ")} +${labels.length - max}` : labels.join(", ");
}

export function pluralize(count: number, singular: string, plural: string = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * "8–12 reps", "10 reps", "45 sec" for a planned set; a cardio set reads
 * "10 min · Zone 2" (with "· 25.0 km" when it has a distance target).
 */
export function describeRoutineSet(set: RoutineSetDTO, unit: WeightUnit, trackingType?: TrackingType): string {
  if (trackingType === "cardio") {
    const parts = [
      set.targetDurationSec ? `${Math.round(set.targetDurationSec / 60)} min` : null,
      set.targetDistanceM ? formatKm(set.targetDistanceM) : null,
      set.targetZone ? `Zone ${set.targetZone}` : null,
    ].filter((part): part is string => Boolean(part));
    return parts.length > 0 ? parts.join(" · ") : "No target";
  }
  if (set.targetDurationSec) return formatDuration(set.targetDurationSec);
  const reps =
    set.repMin && set.repMax && set.repMin !== set.repMax
      ? `${set.repMin}–${set.repMax}`
      : set.repMax || set.repMin
        ? String(set.repMax || set.repMin)
        : "";
  const weight = set.targetWeightKg ? `${fromKg(set.targetWeightKg, unit, 1)} ${unit}` : "";
  if (weight && reps) return `${weight} × ${reps}`;
  if (reps) return `${reps} reps`;
  return weight || "No target";
}

/** Value for an `<input type="datetime-local">` showing an instant in the device's zone. */
export function toDateTimeLocalValue(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

/** "25.3 km"; two decimals under 10 km ("5.25 km"). */
export function formatKm(distanceM: number): string {
  const km = distanceM / 1000;
  return `${km < 10 ? km.toFixed(2) : km.toFixed(1)} km`;
}

/** Average speed in km/h, split so only the number can be mono; null without both values. */
export function formatSpeed(
  distanceM: number | null | undefined,
  seconds: number | null | undefined
): { value: string; unit: "km/h" } | null {
  if (!distanceM || !seconds || distanceM <= 0 || seconds <= 0) return null;
  const kmh = distanceM / 1000 / (seconds / 3600);
  if (!Number.isFinite(kmh) || kmh <= 0) return null;
  return { value: kmh.toFixed(1), unit: "km/h" };
}

/** True when every entry is "cardio" (the muscle groups of a ride, a run): its sets and volume are not shown. */
export function isCardioOnly(muscleGroupsOrTypes: ReadonlyArray<string>): boolean {
  return muscleGroupsOrTypes.length > 0 && muscleGroupsOrTypes.every((value) => value === "cardio");
}

/**
 * The time a finished session shows: its own length, or its cardio sets' time
 * when that is longer (a ride typed into a workout after it was done). A gym
 * workout has no cardio time, so it shows its length as before.
 */
export function shownDurationSec(durationSec: number | null | undefined, cardioSec: number | null | undefined): number | null {
  const cardio = cardioSec ?? 0;
  if (cardio > (durationSec ?? 0)) return cardio;
  return durationSec ?? null;
}

/**
 * The parts of a finished session's one-line summary. A gym workout reads as
 * before ("1h 5m · 17 sets · 3,200 kg"); a ride drops the set count and adds
 * its distance ("1h 5m · 25.3 km"); a mixed session shows both. Pass no
 * `volumeLabel` where the line never showed volume.
 */
export function sessionSummaryParts(
  session: {
    durationSec: number | null;
    muscleGroups: ReadonlyArray<string>;
    totals: { completedSets: number; volumeKg: number; distanceM?: number; cardioSec?: number };
  },
  volumeLabel?: (volumeKg: number) => string | null
): string[] {
  const distance = session.totals.distanceM ?? 0;
  return [
    formatDurationShort(shownDurationSec(session.durationSec, session.totals.cardioSec)),
    isCardioOnly(session.muscleGroups) ? null : pluralize(session.totals.completedSets, "set"),
    volumeLabel && session.totals.volumeKg > 0 ? volumeLabel(session.totals.volumeKg) : null,
    distance > 0 ? formatKm(distance) : null,
  ].filter((part): part is string => Boolean(part));
}
