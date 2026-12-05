/**
 * The exercise list in the browser. It is fetched once and searched locally,
 * so the picker answers instantly and keeps working on a weak gym connection.
 */
import { api } from "@/lib/client/api";
import {
  cardioSearchFamily,
  nameMatchesCardioFamily,
  normalizeExerciseName,
  searchTokens,
  type MuscleGroup,
} from "@/lib/workouts/taxonomy";
import type { ExerciseDTO } from "@/lib/workouts/types";

let catalogPromise: Promise<ExerciseDTO[]> | null = null;

/** Alphabetical, ignoring case and accents ("Ab Roller" before "barbell curl"). */
const byName = (a: ExerciseDTO, b: ExerciseDTO): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

export function loadExerciseCatalog(force: boolean = false): Promise<ExerciseDTO[]> {
  if (!catalogPromise || force) {
    catalogPromise = api<{ exercises: ExerciseDTO[] }>("/api/exercises")
      .then((data) => data.exercises)
      .catch((err) => {
        catalogPromise = null;
        throw err;
      });
  }
  return catalogPromise;
}

/** Adds a just-created (or replaces a just-edited) custom exercise without refetching the whole list. */
export function addToExerciseCatalog(exercise: ExerciseDTO): void {
  if (!catalogPromise) return;
  catalogPromise = catalogPromise.then((list) =>
    [...list.filter((item) => item.id !== exercise.id), exercise].sort(byName)
  );
}

/** Drops a deleted custom exercise from the list in the browser. */
export function removeFromExerciseCatalog(exerciseId: string): void {
  if (!catalogPromise) return;
  catalogPromise = catalogPromise.then((list) => list.filter((item) => item.id !== exerciseId));
}

const isCardio = (exercise: ExerciseDTO): boolean => exercise.muscleGroup === "cardio" || exercise.trackingType === "cardio";

export interface ExerciseFilter {
  query: string;
  muscleGroup: MuscleGroup | "all";
  equipment: string | "all";
}

/**
 * Filters and ranks exercises for a search-box value and the chosen chips.
 * With an empty search box the list is alphabetical (the user's own exercises
 * first); with search text it is ranked by how well the name matches.
 */
export function filterExercises(list: ExerciseDTO[], filter: ExerciseFilter): ExerciseDTO[] {
  const tokens = searchTokens(filter.query);
  const wholeQuery = normalizeExerciseName(filter.query);

  const matchesChips = (exercise: ExerciseDTO): boolean =>
    (filter.muscleGroup === "all" || exercise.muscleGroup === filter.muscleGroup) &&
    (filter.equipment === "all" || exercise.equipment === filter.equipment);

  if (tokens.length === 0) {
    return list
      .filter(matchesChips)
      .sort((a, b) => Number(b.isCustom) - Number(a.isCustom) || byName(a, b));
  }

  // Everyday cardio words ("bike", "run"): each one also matches cardio
  // exercises named with another word of its family. When no cardio exercise
  // in the list is named with the family, the word matches the whole Cardio
  // group instead, so the search never comes back empty for "ride".
  const families = new Map<string, { words: readonly string[]; wholeGroup: boolean }>();
  for (const token of tokens) {
    const words = cardioSearchFamily(token);
    if (!words || families.has(token)) continue;
    const named = list.some((exercise) => isCardio(exercise) && nameMatchesCardioFamily(normalizeExerciseName(exercise.name), words));
    families.set(token, { words, wholeGroup: !named });
  }

  const scored: Array<{ exercise: ExerciseDTO; score: number }> = [];
  for (const exercise of list) {
    if (!matchesChips(exercise)) continue;
    const name = normalizeExerciseName(exercise.name);
    const haystack = `${name} ${exercise.primaryMuscle} ${exercise.muscleGroup} ${exercise.equipment}`.toLowerCase();
    const cardio = families.size > 0 && isCardio(exercise);
    const familyNameHit = (token: string): boolean => {
      const family = families.get(token);
      return Boolean(family && cardio && nameMatchesCardioFamily(name, family.words));
    };
    const matches = (token: string): boolean =>
      haystack.includes(token) || familyNameHit(token) || Boolean(cardio && families.get(token)?.wholeGroup);
    if (!tokens.every(matches)) continue;

    let score = 3;
    if (name === wholeQuery) score = 0;
    else if (name.startsWith(wholeQuery)) score = 1;
    // A cardio exercise named for the family ranks above other names that
    // merely contain the letters ("Treadmill Running" before "Crunch" for "run").
    else if (cardio && tokens.every((token) => name.includes(token) || familyNameHit(token))) score = 1.5;
    else if (tokens.every((token) => name.includes(token))) score = 2;
    scored.push({ exercise, score });
  }

  return scored
    .sort(
      (a, b) =>
        a.score - b.score ||
        Number(b.exercise.isCustom) - Number(a.exercise.isCustom) ||
        a.exercise.name.length - b.exercise.name.length ||
        byName(a.exercise, b.exercise)
    )
    .map((item) => item.exercise);
}

const RECENT_KEY = "ft:recent-exercises";

export function recentExerciseIds(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function rememberExercises(ids: string[]): void {
  try {
    const merged = [...ids, ...recentExerciseIds().filter((id) => !ids.includes(id))].slice(0, 24);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(merged));
  } catch {
    // Not essential.
  }
}
