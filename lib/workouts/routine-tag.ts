/**
 * The short name of a routine in the 7-day week plan (the full name is in the
 * cell's label and tooltip). Pure, so it can be tested on its own.
 */

/** Longest tag that fits a day cell on a 375px phone. */
const MAX_TAG_LENGTH = 5;

/** Initials of up to three words ("Upper body A" -> "UBA"); a name of five letters or fewer stays whole. */
export function initialsTag(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= MAX_TAG_LENGTH) return trimmed;
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 1) return trimmed.slice(0, 4);
  return words
    .slice(0, 3)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

function firstWordTag(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return Array.from(first).slice(0, MAX_TAG_LENGTH).join("");
}

/**
 * The first word of the name, at most five letters ("Push Day" -> "Push",
 * "Upper body A" -> "Upper"). When another routine in `names` would get the
 * same tag ("Upper body A" and "Upper body B"), both fall back to their
 * initials ("UBA", "UBB"), so two different routines never look the same.
 * When the initials clash too, see `distinctTag`.
 */
export function routineTag(name: string, names: readonly string[] = []): string {
  const tag = firstWordTag(name);
  if (!tag) return initialsTag(name);
  const own = name.trim().toLowerCase();
  const key = tag.toLowerCase();
  const rivals = names.filter((other) => other.trim().toLowerCase() !== own && firstWordTag(other).toLowerCase() === key);
  if (rivals.length === 0) return tag;
  const initials = initialsTag(name);
  if (!rivals.some((other) => initialsTag(other).toLowerCase() === initials.toLowerCase())) return initials;
  const others = names.filter((other) => other.trim().toLowerCase() !== own && !rivals.includes(other));
  return distinctTag(name, rivals, others) ?? initials;
}

const wordsOf = (name: string) => name.trim().split(/\s+/).filter(Boolean);
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A tag for names whose first words and initials both clash (the Coach's
 * "Indoor tempo ride 3 × 10 min" and "Indoor threshold ride 4 × 8 min", both
 * "ITR"): leave out the words every rival shares at the start, and take the
 * first word left ("Tempo", "Thres"). When that still clashes ("Indoor
 * endurance ride 60 min" and "... 90 min"), its first letters and the first
 * number after it ("End60", "End90"). Never a tag that starts with a digit,
 * a rival's tag, or another routine's first-word tag; null when none is left.
 */
function distinctTag(name: string, rivals: readonly string[], others: readonly string[]): string | null {
  const words = wordsOf(name);
  const rivalWords = rivals.map(wordsOf);
  let shared = 0;
  while (
    shared < words.length - 1 &&
    rivalWords.every((other) => (other[shared] ?? "").toLowerCase() === words[shared].toLowerCase())
  ) {
    shared += 1;
  }
  const word = (list: readonly string[]) => list[shared] ?? "";
  const plain = (list: readonly string[]) => capitalized(Array.from(word(list)).slice(0, MAX_TAG_LENGTH).join(""));
  const numbered = (list: readonly string[]) => {
    const number = list.slice(shared + 1).find((item) => /^\d/.test(item))?.match(/^\d+/)?.[0] ?? "";
    if (!number || number.length >= MAX_TAG_LENGTH) return "";
    const letters = Math.min(3, MAX_TAG_LENGTH - number.length);
    return capitalized(Array.from(word(list)).slice(0, letters).join("")) + number;
  };
  const taken = new Set(others.map((other) => firstWordTag(other).toLowerCase()));
  for (const make of [plain, numbered]) {
    const mine = make(words);
    if (!mine || /^\d/.test(mine) || taken.has(mine.toLowerCase())) continue;
    if (rivalWords.every((other) => make(other).toLowerCase() !== mine.toLowerCase())) return mine;
  }
  return null;
}
