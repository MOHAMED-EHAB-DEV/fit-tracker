/**
 * The week plan's shape and which planned session Today puts forward. Pure,
 * shared by the server, the Train tab and the validation schema.
 */
import type { RoutineKind } from "@/lib/training/load";

/** At most this many sessions on one day. */
export const MAX_SESSIONS_PER_DAY = 2;

/**
 * A stored day's routines, in order: `routineIds` when the day has it (written
 * since two sessions a day), else the older single `routineId`. Read lazily:
 * older documents are never rewritten.
 */
export function storedRoutineIds(day: { routineIds?: ReadonlyArray<unknown> | null; routineId?: unknown }): string[] {
  if (Array.isArray(day.routineIds)) return day.routineIds.filter(Boolean).map(String);
  return day.routineId ? [String(day.routineId)] : [];
}

export interface PlannedSession {
  id: string;
  kind: RoutineKind;
}

/** A session finished today: its routine (null without one) and what kind of training it was. */
export interface DoneSession {
  routineId: string | null;
  kind: RoutineKind;
}

/**
 * The kind of a finished session from its summary: cardio when every exercise
 * is cardio, gym when none is, mixed otherwise.
 */
export function doneSessionKind(session: { muscleGroups: readonly string[]; activities?: readonly string[] | null }): RoutineKind {
  const hasCardio = (session.activities?.length ?? 0) > 0 || session.muscleGroups.includes("cardio");
  if (!hasCardio) return "gym";
  return session.muscleGroups.length > 0 && session.muscleGroups.every((group) => group === "cardio") ? "cardio" : "mixed";
}

export interface TodayPlanState<T extends PlannedSession> {
  /** The planned session to start next, or null. */
  next: T | null;
  /** The other planned session still to do, or null. */
  later: T | null;
  /** Which of the day's two sessions `next` is (1 or 2); null on a day with one or none. */
  position: 1 | 2 | null;
}

/**
 * One routine planned: as before, anything finished today ends the day's plan
 * (the card shows what was done). Two planned: each finished session ticks the
 * planned one with its routine, else the first planned one of the same kind
 * (a ride logged with Add cardio ticks the planned ride); the first one left
 * is put forward and the other one named. When both are ticked the card shows
 * what was done.
 */
export function todayPlanState<T extends PlannedSession>(
  planned: readonly T[],
  done: ReadonlyArray<DoneSession>
): TodayPlanState<T> {
  if (planned.length === 0) return { next: null, later: null, position: null };
  if (planned.length === 1) return { next: done.length > 0 ? null : planned[0], later: null, position: null };
  let remaining = [...planned];
  const unmatched: DoneSession[] = [];
  for (const session of done) {
    const index = session.routineId ? remaining.findIndex((item) => item.id === session.routineId) : -1;
    if (index === -1) unmatched.push(session);
    else remaining = remaining.filter((_, position) => position !== index);
  }
  for (const session of unmatched) {
    const index = remaining.findIndex((item) => item.kind === session.kind);
    if (index !== -1) remaining = remaining.filter((_, position) => position !== index);
  }
  if (remaining.length === 0) return { next: null, later: null, position: null };
  return {
    next: remaining[0],
    later: remaining[1] ?? null,
    position: planned.indexOf(remaining[0]) === 0 ? 1 : 2,
  };
}
