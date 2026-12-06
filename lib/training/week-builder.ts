/**
 * The Coach's week (Phase 4): the form's answers, reading a model's proposal
 * (`normalizeWeek`), and the week built without AI (`buildWeekByRules`) when
 * the model fails, its quota is used up, or its answer has nothing usable.
 * Pure: the server and the Train tab share it.
 *
 * A proposal is seven days in week order; each day holds at most two entries
 * (one or two, as the user chose), each a routine of the user's or a block.
 * Nothing is saved until "Apply week" (lib/training/week-apply.ts).
 */
import { availableBlocks, CARDIO_BLOCK_KEYS, type BikeAccess, type BlockInfo, type CardioBlockKey } from "@/lib/training/blocks";
import type { RoutineKind } from "@/lib/training/load";
import { weekHints, type SessionFacts, type WeekHint, type WeekHintRule } from "@/lib/training/rules";
import { WEEKDAY_KEYS, type WeekdayKey } from "@/lib/time";

export const WEEK_PRIORITIES = ["riding", "strength", "both", "fat_loss"] as const;
export type WeekPriority = (typeof WEEK_PRIORITIES)[number];
export const ROUTINE_SOURCES = ["mine", "coach"] as const;
export type RoutineSource = (typeof ROUTINE_SOURCES)[number];
/**
 * The longest session the form offers, in minutes. It starts at an hour (the
 * blocks last 30 minutes, recovery, or 55 and more, so 45 left a week of
 * recovery rides only), and 1 h 15 min fits the tempo and threshold sessions:
 * about 70 minutes with warm-up, recoveries and cool-down.
 */
export const LONGEST_SESSION_CHOICES = [60, 75, 90, 120, 180, 240] as const;
/** A reason the model gives for an entry, at most this long. */
export const MAX_REASON_LENGTH = 140;

export interface WeekForm {
  priority: WeekPriority;
  /** The days the user can train (at least one). */
  freeDays: WeekdayKey[];
  sessionsPerDay: 1 | 2;
  longestMinutes: number;
  bike: BikeAccess;
  /** "mine": use my routines where they fit; "coach": let the Coach choose (blocks). */
  source: RoutineSource;
}

/** One of the user's routines, as the week sees it (`facts.name` is its name). */
export interface WeekRoutine {
  id: string;
  facts: SessionFacts;
  /** The block an earlier "Apply week" made it from (kept until the routine is archived). */
  blockKey?: string;
}

export type WeekEntryRef = { type: "routine"; id: string } | { type: "block"; id: string };

export interface WeekEntry {
  ref: WeekEntryRef;
  name: string;
  kind: RoutineKind;
  minutes: number;
  facts: SessionFacts;
  /** One line on why it is there (may be empty). */
  reason: string;
}

export interface ProposedDay {
  dayOfWeek: WeekdayKey;
  entries: WeekEntry[];
}

export interface WeekProposal {
  /** Seven days, in the user's week order. */
  days: ProposedDay[];
  hints: WeekHint[];
  /** True when the rules built it (the model failed or gave nothing usable). */
  builtWithoutAi: boolean;
  summary: string;
}

export interface WeekContext {
  form: WeekForm;
  /** The user's routines (not archived), in the order the prompt lists them. */
  routines: WeekRoutine[];
  /** The seven weekdays from the user's week start. */
  weekDays: WeekdayKey[];
  /** The last four weeks' load (see `recentWeeklyLoads`), for the load hint. */
  recentWeeklyLoads: number[];
}

/** "r1", "r2" ... for the user's routines: models copy short names better than 24-digit ids. */
export function routineAlias(index: number): string {
  return `r${index + 1}`;
}

export function entryForRoutine(routine: WeekRoutine, reason = ""): WeekEntry {
  return {
    ref: { type: "routine", id: routine.id },
    name: routine.facts.name,
    kind: routine.facts.kind,
    minutes: routine.facts.minutes,
    facts: routine.facts,
    reason,
  };
}

export function entryForBlock(block: BlockInfo, reason = ""): WeekEntry {
  return {
    ref: { type: "block", id: block.id },
    name: block.name,
    kind: block.kind,
    minutes: block.facts.minutes,
    facts: block.facts,
    reason,
  };
}

/**
 * A block as a week shows it: the routine an earlier "Apply week" made from it
 * when there is one (that block with the user's edits, and what "Apply week"
 * plans in its place), else the block itself.
 */
function blockOrMadeEntry(routines: readonly WeekRoutine[], block: BlockInfo, reason = ""): WeekEntry {
  const made = routines.find((routine) => routine.blockKey === block.id);
  return made ? entryForRoutine(made, reason) : entryForBlock(block, reason);
}

/** The week's hints for a proposal (also after a swap or a removal on the Train tab). */
export function proposalHints(days: readonly ProposedDay[], recentWeeklyLoads: readonly number[]): WeekHint[] {
  return weekHints(
    days.map((day) => ({ dayOfWeek: day.dayOfWeek, sessions: day.entries.map((entry) => entry.facts) })),
    recentWeeklyLoads
  );
}

const sameRef = (a: WeekEntryRef, b: WeekEntryRef) => a.type === b.type && a.id === b.id;

function emptyDays(weekDays: readonly WeekdayKey[]): ProposedDay[] {
  return weekDays.map((dayOfWeek) => ({ dayOfWeek, entries: [] }));
}

const textOf = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

/**
 * Reads a model's answer into a week, keeping only what is valid: a routine
 * alias from the list or a block key that exists for the user's bike, on a free
 * day, no longer than the longest session, not twice on one day, at most the
 * sessions a day the user chose. A block the user already has a routine for
 * (made by an earlier "Apply week") becomes that routine, so a block and its
 * routine are never both on one day. Returns null when nothing usable is left
 * (or the answer is not a week at all): the caller then builds the week by rules.
 */
export function normalizeWeek(raw: unknown, context: WeekContext): WeekProposal | null {
  if (!raw || typeof raw !== "object") return null;
  const rawDays = (raw as { days?: unknown }).days;
  if (!Array.isArray(rawDays)) return null;

  const { form } = context;
  const free = new Set(form.freeDays);
  const byAlias = new Map(context.routines.map((routine, index) => [routineAlias(index), routine]));
  const blocks = new Map(availableBlocks(form.bike).map((block) => [block.key, block]));
  const days = emptyDays(context.weekDays);

  for (const rawDay of rawDays) {
    if (!rawDay || typeof rawDay !== "object") continue;
    const dayKey = textOf((rawDay as { day?: unknown }).day, 20).toLowerCase() as WeekdayKey;
    if (!(WEEKDAY_KEYS as readonly string[]).includes(dayKey) || !free.has(dayKey)) continue;
    const day = days.find((item) => item.dayOfWeek === dayKey);
    const sessions = (rawDay as { sessions?: unknown }).sessions;
    if (!day || !Array.isArray(sessions)) continue;
    for (const session of sessions) {
      if (day.entries.length >= form.sessionsPerDay) break;
      if (!session || typeof session !== "object") continue;
      const ref = textOf((session as { ref?: unknown }).ref, 40);
      const reason = textOf((session as { reason?: unknown }).reason, MAX_REASON_LENGTH);
      const routine = byAlias.get(ref.toLowerCase());
      const block = routine ? undefined : blocks.get(ref.toLowerCase() as BlockInfo["key"]);
      const entry = routine ? entryForRoutine(routine, reason) : block ? blockOrMadeEntry(context.routines, block, reason) : null;
      if (!entry || entry.minutes > form.longestMinutes) continue;
      if (day.entries.some((existing) => sameRef(existing.ref, entry.ref))) continue;
      day.entries.push(entry);
    }
  }

  if (days.every((day) => day.entries.length === 0)) return null;
  const summary = textOf((raw as { summary?: unknown }).summary, 400);
  return { days, hints: proposalHints(days, context.recentWeeklyLoads), builtWithoutAi: false, summary };
}

// ----- The week built without AI ------------------------------------------------

/** Rules a placement must not break (the load hint can still show). */
const PLACEMENT_RULES: ReadonlySet<WeekHintRule> = new Set(["same-day", "legs-before-hard", "hard-in-a-row"]);

/** The longest steady block that fits, for the week's long session. */
const LONG_SESSION_ORDER: readonly CardioBlockKey[] = ["long-ride", "endurance-120", "endurance-90", "endurance-60", "recovery-30"];

type Slot = { block: string } | { long: true };

/** One session a training day, in order of importance, per priority (the first N are used). */
const PRIMARY_SLOTS: Record<WeekPriority, readonly Slot[]> = {
  riding: [{ long: true }, { block: "threshold-4x8" }, { block: "endurance-60" }, { block: "tempo-3x10" }, { block: "recovery-30" }, { block: "hard-5x3" }],
  both: [{ block: "riders-legs" }, { long: true }, { block: "threshold-4x8" }, { block: "riders-back-core" }, { block: "endurance-60" }, { block: "recovery-30" }],
  fat_loss: [{ block: "full-body" }, { block: "endurance-60" }, { block: "full-body" }, { long: true }, { block: "tempo-3x10" }, { block: "recovery-30" }],
  // Strength depends on how many days there are (a split needs enough of them): see strengthSlots.
  strength: [],
};

function strengthSlots(trainingDays: number): Slot[] {
  const keys =
    trainingDays <= 3
      ? Array.from({ length: trainingDays }, () => "full-body")
      : trainingDays === 4
        ? ["upper-strength", "lower-strength", "upper-strength", "lower-strength"]
        : trainingDays === 5
          ? ["push-hypertrophy", "pull-hypertrophy", "legs-hypertrophy", "upper-strength", "lower-strength"]
          : ["push-hypertrophy", "pull-hypertrophy", "legs-hypertrophy", "push-hypertrophy", "pull-hypertrophy", "legs-hypertrophy"];
  return keys.map((block) => ({ block }));
}

/** Second sessions (two a day): an easy ride after a gym day; for riding, back and core on an easy-ride day. */
const MAX_SECOND_SESSIONS = 3;

interface Builder {
  form: WeekForm;
  /** Each block for the user's bike by key, as the week shows it (see blockOrMadeEntry), its summary as the reason. */
  entries: Map<string, WeekEntry>;
}

/** The block with this key, as the week shows it, when it exists for the user's bike and fits the longest session. */
function fitting(builder: Builder, key: string): WeekEntry | null {
  const entry = builder.entries.get(key);
  return entry && entry.minutes <= builder.form.longestMinutes ? entry : null;
}

/** The block for a slot, or the nearest one that fits the longest session; null when none does. */
function entryForSlot(builder: Builder, slot: Slot): WeekEntry | null {
  if ("long" in slot) {
    for (const key of LONG_SESSION_ORDER) {
      const entry = fitting(builder, key);
      if (entry) return entry;
    }
    return null;
  }
  const wanted = fitting(builder, slot.block);
  if (wanted) return wanted;
  const block = builder.entries.get(slot.block);
  if (block?.kind === "cardio") {
    // Too long: the longest easy ride that fits.
    for (const key of ["endurance-90", "endurance-60", "recovery-30"]) {
      const easy = fitting(builder, key);
      if (easy) return easy;
    }
    return null;
  }
  for (const key of ["full-body", "riders-legs", "riders-back-core"]) {
    const gym = fitting(builder, key);
    if (gym && gym.facts.heavyLegs === block?.facts.heavyLegs) return gym;
  }
  return null;
}

/** An easier stand-in for a hard session, so the placement can follow the rules. */
function easierEntry(builder: Builder, entry: WeekEntry): WeekEntry | null {
  if (entry.facts.hardCardio) {
    for (const key of ["endurance-90", "endurance-60", "recovery-30"]) {
      const easy = fitting(builder, key);
      if (easy && !easy.facts.hardCardio) return easy;
    }
  }
  if (entry.facts.heavyLegs) {
    for (const key of ["riders-back-core", "upper-strength", "pull-hypertrophy"]) {
      const gym = fitting(builder, key);
      if (gym && !gym.facts.heavyLegs) return gym;
    }
  }
  return null;
}

/** One of the user's routines stands in for a block only within this share of the block's minutes. */
const OWN_ROUTINE_MINUTES_SHARE = 1 / 3;

/**
 * Uses one of the user's routines in place of a block when one of the same
 * kind and weight lasts about as long (within a third of the block's minutes),
 * so a short plank routine or an empty new one never takes a gym session's
 * place and a short walk never a long ride's. A cardio routine must also aim at
 * the same top zone, so an easy ride never takes a tempo session's place. A
 * routine made from a block by an earlier "Apply week" already stands for its
 * own block (see blockOrMadeEntry) and never for another.
 */
function withOwnRoutines(context: WeekContext, entries: WeekEntry[]): WeekEntry[] {
  const used = new Map<string, number>();
  return entries.map((entry) => {
    if (entry.ref.type !== "block") return entry;
    const candidates = context.routines.filter(
      (routine) =>
        !routine.blockKey &&
        routine.facts.kind === entry.kind &&
        routine.facts.minutes <= context.form.longestMinutes &&
        Math.abs(routine.facts.minutes - entry.minutes) <= entry.minutes * OWN_ROUTINE_MINUTES_SHARE &&
        routine.facts.hardCardio === entry.facts.hardCardio &&
        routine.facts.heavyLegs === entry.facts.heavyLegs &&
        (entry.kind !== "cardio" || routine.facts.topZone === entry.facts.topZone)
    );
    if (candidates.length === 0) return entry;
    // The least used so far, in list order.
    const routine = candidates.reduce((best, item) => ((used.get(item.id) ?? 0) < (used.get(best.id) ?? 0) ? item : best));
    used.set(routine.id, (used.get(routine.id) ?? 0) + 1);
    return entryForRoutine(routine, `Your routine, in place of ${entry.name}.`);
  });
}

function* permutations<T>(items: readonly T[], keyOf: (item: T) => string): Generator<T[]> {
  if (items.length <= 1) {
    yield [...items];
    return;
  }
  const seen = new Set<string>();
  for (let index = 0; index < items.length; index += 1) {
    const key = keyOf(items[index]);
    if (seen.has(key)) continue;
    seen.add(key);
    const rest = [...items.slice(0, index), ...items.slice(index + 1)];
    for (const tail of permutations(rest, keyOf)) yield [items[index], ...tail];
  }
}

function placementBreaksRules(days: readonly ProposedDay[]): boolean {
  return proposalHints(days, []).some((hint) => PLACEMENT_RULES.has(hint.rule));
}

function placed(weekDays: readonly WeekdayKey[], trainingDays: readonly WeekdayKey[], order: readonly WeekEntry[]): ProposedDay[] {
  const days = emptyDays(weekDays);
  order.forEach((entry, index) => days.find((day) => day.dayOfWeek === trainingDays[index])!.entries.push(entry));
  return days;
}

/**
 * Builds a week from the form alone, by fixed conventions: one session per
 * training day from the priority's list (the first ones matter most), at least
 * one rest day, every block within the longest session, the user's own
 * routines where one of the same kind and weight fits ("use my routines"),
 * placed so that no hard cardio shares a day with heavy legs or follows them
 * and no three hard days come in a row (hard sessions are swapped for easier
 * ones until a placement works). With two a day, a few days get an easy second
 * session. The load hint can still show.
 */
export function buildWeekByRules(context: WeekContext): WeekProposal {
  const { form, weekDays } = context;
  const builder: Builder = {
    form,
    entries: new Map(availableBlocks(form.bike).map((block) => [block.key, blockOrMadeEntry(context.routines, block, block.summary)])),
  };

  const free = weekDays.filter((day) => form.freeDays.includes(day));
  // Seven free days: the last one stays a rest day.
  const trainingDays = free.length === 7 ? free.slice(0, 6) : free;
  const slots = form.priority === "strength" ? strengthSlots(trainingDays.length) : PRIMARY_SLOTS[form.priority].slice(0, trainingDays.length);

  let primaries = slots.map((slot) => entryForSlot(builder, slot)).filter((entry): entry is WeekEntry => entry !== null);
  if (form.source === "mine") primaries = withOwnRoutines(context, primaries);
  const days = trainingDays.slice(0, primaries.length);

  // Place them; when no order follows the rules, make the hardest remaining session easier and try again.
  let week: ProposedDay[] | null = null;
  for (let attempt = 0; attempt <= primaries.length * 2 && !week; attempt += 1) {
    for (const order of permutations(primaries, (entry) => `${entry.ref.type}:${entry.ref.id}`)) {
      const candidate = placed(weekDays, days, order);
      if (!placementBreaksRules(candidate)) {
        week = candidate;
        break;
      }
    }
    if (week) break;
    const index = [...primaries].reverse().findIndex((entry) => easierEntry(builder, entry) !== null);
    if (index === -1) break;
    const target = primaries.length - 1 - index;
    const easier = easierEntry(builder, primaries[target])!;
    primaries = primaries.map((entry, position) => (position === target ? easier : entry));
  }
  week ??= placed(weekDays, days, primaries);

  if (form.sessionsPerDay === 2) addSecondSessions(builder, context, week);

  const count = week.reduce((sum, day) => sum + day.entries.length, 0);
  const trainingDayCount = week.filter((day) => day.entries.length > 0).length;
  return {
    days: week,
    hints: proposalHints(week, context.recentWeeklyLoads),
    builtWithoutAi: true,
    summary:
      count === 0
        ? "Nothing fits the longest session you chose."
        : `${count} ${count === 1 ? "session" : "sessions"} on ${trainingDayCount} ${trainingDayCount === 1 ? "day" : "days"}, built from your answers.`,
  };
}

function addSecondSessions(builder: Builder, context: WeekContext, week: ProposedDay[]): void {
  const riding = builder.form.priority === "riding";
  const second = fitting(builder, riding ? "riders-back-core" : "recovery-30");
  if (!second) return;
  const entry = builder.form.source === "mine" ? withOwnRoutines(context, [second])[0] : second;
  let added = 0;
  for (const day of week) {
    if (added >= MAX_SECOND_SESSIONS) break;
    if (day.entries.length !== 1) continue;
    const first = day.entries[0];
    const suits = riding ? first.kind === "cardio" && !first.facts.hardCardio : first.kind === "gym";
    if (!suits || sameRef(first.ref, entry.ref)) continue;
    day.entries.push(entry);
    if (placementBreaksRules(week)) day.entries.pop();
    else added += 1;
  }
}

/** Whether a block key is a cardio block's (the prompt lists cardio and gym blocks apart). */
export function isCardioBlockKey(key: string): key is CardioBlockKey {
  return (CARDIO_BLOCK_KEYS as readonly string[]).includes(key);
}
