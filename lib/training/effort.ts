/**
 * Effort on the 1-10 scale (the session-RPE scale behind load), in words.
 * Pure: shared by the cardio log form, the finish summary, the set picker
 * and the detail page, so a number always reads the same.
 */
import { ZONE_NAMES, zoneForEffort, type Zone } from "@/lib/training/zones";

export const EFFORT_CHOICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

const WORDS: Record<number, string> = {
  1: "Very easy",
  2: "Easy",
  3: "Easy",
  4: "Steady",
  5: "Moderate",
  6: "Moderate",
  7: "Hard",
  8: "Hard",
  9: "Very hard",
  10: "All out",
};

/** "Moderate" for 5 or 6; a half (6.5) reads as the whole number above it. */
export function effortWord(effort: number): string {
  const whole = Math.min(10, Math.max(1, Math.ceil(effort)));
  return WORDS[whole];
}

/** "6 · Moderate · zone 3 (Tempo)". */
export function describeEffort(effort: number): string {
  const zone: Zone = zoneForEffort(effort);
  return `${effort} · ${effortWord(effort)} · zone ${zone} (${ZONE_NAMES[zone]})`;
}

/** The line under the picker before anything is chosen. */
export const EFFORT_SCALE_HINT = "1 is very easy, 10 is all out.";
