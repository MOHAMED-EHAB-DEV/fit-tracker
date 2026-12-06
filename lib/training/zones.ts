/**
 * Five training zones on one scale, used for targets, time in zone and load.
 * Pure (no database or framework imports) and computed on read: only the
 * user's maximum heart rate and FTP are stored.
 *
 * These are product conventions for training, not medical advice.
 *
 * | Zone | Name      | % of max heart rate | % of FTP  | Effort 1-10 |
 * |------|-----------|---------------------|-----------|-------------|
 * | 1    | Recovery  | below 60            | 55 or less| 1-2         |
 * | 2    | Endurance | 60 to 70            | 56 to 75  | 3-4         |
 * | 3    | Tempo     | 70 to 80            | 76 to 90  | 5-6         |
 * | 4    | Threshold | 80 to 90            | 91 to 105 | 7-8         |
 * | 5    | Hard      | 90 to 100           | above 105 | 9-10        |
 */
import { PROFILE_LIMITS } from "@/lib/users/limits";

export const ZONES = [1, 2, 3, 4, 5] as const;
export type Zone = (typeof ZONES)[number];

export const ZONE_NAMES: Record<Zone, string> = {
  1: "Recovery",
  2: "Endurance",
  3: "Tempo",
  4: "Threshold",
  5: "Hard",
};

/**
 * Heart-rate zones as % of maximum heart rate: the common five-zone model
 * (50-60-70-80-90-100 %, as used by most watch makers), with zone 1 taking
 * everything below 60 %. A value on a boundary belongs to the higher zone.
 */
export const HR_ZONE_FLOORS_PCT: Record<Zone, number> = { 1: 0, 2: 60, 3: 70, 4: 80, 5: 90 };

/**
 * Power zones as % of FTP: Coggan's power levels (Allen and Coggan, "Training
 * and Racing with a Power Meter") with levels 5 to 7 merged into zone 5. Each
 * level's top is inclusive (55 % is zone 1, 56 % zone 2), as in Coggan's table.
 */
export const POWER_ZONE_CEILINGS_PCT: Record<Exclude<Zone, 5>, number> = { 1: 55, 2: 75, 3: 90, 4: 105 };

/** Effort that stands for a zone when only heart rate or power is known (the plan's decision 5). */
export const EFFORT_FOR_ZONE: Record<Zone, number> = { 1: 2, 2: 4, 3: 6, 4: 8, 5: 9.5 };

/** The stored maximum heart rate's limits (shared with forms and the server schema). */
const MAX_HR_RANGE = PROFILE_LIMITS.maxHr;

/**
 * Estimated maximum heart rate: 208 - 0.7 x age (Tanaka, Monahan and Seals,
 * J Am Coll Cardiol 2001;37:153-156). Shown as an estimate; null without an age.
 */
export function estimateMaxHr(age: number | null | undefined): number | null {
  if (age == null || !Number.isFinite(age) || age < 10 || age > 110) return null;
  const value = Math.round(208 - 0.7 * age);
  return Math.min(MAX_HR_RANGE.max, Math.max(MAX_HR_RANGE.min, value));
}

/** The user's own maximum heart rate, else the estimate from their age. */
export function effectiveMaxHr(profile: { maxHr?: number | null; age?: number | null }): {
  value: number | null;
  estimated: boolean;
} {
  if (profile.maxHr && profile.maxHr >= MAX_HR_RANGE.min && profile.maxHr <= MAX_HR_RANGE.max) {
    return { value: profile.maxHr, estimated: false };
  }
  const estimate = estimateMaxHr(profile.age);
  return { value: estimate, estimated: estimate != null };
}

/** Zone for an effort of 1 to 10 (halves round up: 2.5 is zone 2, 4.5 zone 3). */
export function zoneForEffort(effort: number): Zone {
  return Math.min(5, Math.max(1, Math.ceil(effort / 2))) as Zone;
}

/** Zone for a heart rate, or null without a usable maximum. */
export function zoneForHeartRate(bpm: number | null | undefined, maxHr: number | null | undefined): Zone | null {
  if (!bpm || !maxHr || bpm <= 0 || maxHr <= 0) return null;
  // Compared as bpm x 100 against max x floor: a division would put 55 % at 55.000001 %.
  const at = (zone: Zone) => bpm * 100 >= maxHr * HR_ZONE_FLOORS_PCT[zone];
  if (at(5)) return 5;
  if (at(4)) return 4;
  if (at(3)) return 3;
  if (at(2)) return 2;
  return 1;
}

/** Zone for a power reading, or null without an FTP (FTP is never estimated). */
export function zoneForPower(watts: number | null | undefined, ftpW: number | null | undefined): Zone | null {
  if (!watts || !ftpW || watts <= 0 || ftpW <= 0) return null;
  const within = (zone: Exclude<Zone, 5>) => watts * 100 <= ftpW * POWER_ZONE_CEILINGS_PCT[zone];
  if (within(1)) return 1;
  if (within(2)) return 2;
  if (within(3)) return 3;
  if (within(4)) return 4;
  return 5;
}

export interface ZoneRange {
  zone: Zone;
  name: string;
  /** Lowest value in the zone (null: no floor). */
  min: number | null;
  /** Highest value in the zone (null: no ceiling). */
  max: number | null;
}

/** The five heart-rate zones in beats per minute for a maximum heart rate. */
export function heartRateZones(maxHr: number): ZoneRange[] {
  return ZONES.map((zone) => {
    const floor = HR_ZONE_FLOORS_PCT[zone];
    const nextFloor = zone < 5 ? HR_ZONE_FLOORS_PCT[(zone + 1) as Zone] : null;
    return {
      zone,
      name: ZONE_NAMES[zone],
      min: zone === 1 ? null : Math.ceil((maxHr * floor) / 100),
      max: nextFloor == null ? maxHr : Math.ceil((maxHr * nextFloor) / 100) - 1,
    };
  });
}

/** The five power zones in watts for an FTP. */
export function powerZones(ftpW: number): ZoneRange[] {
  return ZONES.map((zone) => {
    const ceiling = zone < 5 ? POWER_ZONE_CEILINGS_PCT[zone as Exclude<Zone, 5>] : null;
    const previous = zone > 1 ? POWER_ZONE_CEILINGS_PCT[(zone - 1) as Exclude<Zone, 5>] : null;
    return {
      zone,
      name: ZONE_NAMES[zone],
      min: previous == null ? null : Math.floor((ftpW * previous) / 100) + 1,
      max: ceiling == null ? null : Math.floor((ftpW * ceiling) / 100),
    };
  });
}
