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
 */
export function routineTag(name: string, names: readonly string[] = []): string {
  const tag = firstWordTag(name);
  if (!tag) return initialsTag(name);
  const own = name.trim().toLowerCase();
  const key = tag.toLowerCase();
  const clashes = names.some((other) => other.trim().toLowerCase() !== own && firstWordTag(other).toLowerCase() === key);
  return clashes ? initialsTag(name) : tag;
}
