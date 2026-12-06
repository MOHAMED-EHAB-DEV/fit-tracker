import "server-only";
import mongoose from "mongoose";
import { getDb } from "@/lib/db/mongoose";
import ExerciseCatalog from "@/lib/db/models/ExerciseCatalog";
import { ACTIVITIES, ACTIVITY_KEYS, isActivityKey, type ActivityDefinition, type ActivityKey } from "@/lib/workouts/activities";
import { normalizeExerciseName } from "@/lib/workouts/taxonomy";

export interface CardioCatalogEntry {
  activity: ActivityKey;
  exerciseId: string;
  name: string;
  /** An admin archived it: the activity is not offered, and nothing is re-created in its place. */
  archived: boolean;
}

interface EntryDoc {
  _id: unknown;
  name: string;
  activity?: string | null;
  archivedAt?: Date | null;
}

function toEntry(doc: EntryDoc, activity: ActivityKey): CardioCatalogEntry {
  return { activity, exerciseId: String(doc._id), name: doc.name, archived: Boolean(doc.archivedAt) };
}

/** A fixed, namespaced slug, so two first runs at the same moment cannot both create an entry. */
export function activitySlug(key: ActivityKey): string {
  return `cardio-activity-${key.replace(/_/g, "-")}`;
}

/** The activity condition, written so the partial `activity` index applies (its filter is `$type: "string"`). */
function activityIs(keys: readonly ActivityKey[]) {
  return { activity: { $in: [...keys], $type: "string" as const } };
}

async function findMarked(): Promise<Map<ActivityKey, CardioCatalogEntry>> {
  const docs = await ExerciseCatalog.find({ ...activityIs(ACTIVITY_KEYS), isCustom: { $ne: true } })
    .select("_id name activity archivedAt createdAt")
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const found = new Map<ActivityKey, CardioCatalogEntry>();
  for (const doc of docs as unknown as EntryDoc[]) {
    if (isActivityKey(doc.activity) && !found.has(doc.activity)) found.set(doc.activity, toEntry(doc, doc.activity));
  }
  return found;
}

/** Whether some entry already carries the activity key (another run may have marked or created it). */
async function isMarked(key: ActivityKey): Promise<boolean> {
  return Boolean(await ExerciseCatalog.exists(activityIs([key])));
}

/**
 * The name of a new entry. Global names are unique (the admin's rule,
 * lib/admin/exercises.ts): when another global entry, live or archived,
 * already has the name, the new one is "<name> (cardio)".
 */
async function nameFor(activity: ActivityDefinition): Promise<string> {
  const escaped = activity.catalogName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const clash = await ExerciseCatalog.exists({
    isCustom: { $ne: true },
    $or: [{ normalizedName: normalizeExerciseName(activity.catalogName) }, { name: new RegExp(`^${escaped}$`, "i") }],
  });
  return clash ? `${activity.catalogName} (cardio)` : activity.catalogName;
}

async function create(activity: ActivityDefinition): Promise<void> {
  try {
    await ExerciseCatalog.create({
      name: await nameFor(activity),
      slug: activitySlug(activity.key),
      primaryMuscle: activity.primaryMuscle,
      secondaryMuscles: [],
      equipment: activity.equipment,
      category: "cardio",
      trackingType: "cardio",
      metValue: activity.met,
      activity: activity.key,
      instructions: [],
      images: [],
      isCustom: false,
      createdBy: null,
    });
  } catch (err) {
    // Another request created or marked it first (same slug or same key): the caller reads it back.
    if ((err as { code?: number })?.code !== 11000) throw err;
  }
}

/**
 * Makes sure one global catalog entry exists per built-in activity, and
 * returns them. For each activity, the first that applies:
 *  1. an entry already marked with the activity key (archived or not: an
 *     admin's archive is respected);
 *  2. an existing global, live cardio entry whose name is in the activity's
 *     list ("Bicycling", "Stationary Bike", "Running"...): only
 *     the key is added to it (and `updatedAt` moves), nothing else changes;
 *  3. a new global entry.
 *
 * Idempotent and additive: running it again finds everything in step 1 and
 * writes nothing. It is run lazily (the exercise list, the cardio sheet and
 * the cardio log call it), never as a migration, and never touches custom
 * exercises.
 */
export async function ensureCardioCatalog(): Promise<Map<ActivityKey, CardioCatalogEntry>> {
  await getDb();
  const found = await findMarked();
  const missing = ACTIVITIES.filter((activity) => !found.has(activity.key));
  if (missing.length === 0) return found;

  // Global cardio entries without a key. Names are compared after normalizing,
  // because older entries may not have `normalizedName` stored.
  const candidates = (await ExerciseCatalog.find({
    isCustom: { $ne: true },
    archivedAt: null,
    $and: [
      { $or: [{ activity: { $exists: false } }, { activity: null }] },
      { $or: [{ category: "cardio" }, { trackingType: "cardio" }] },
    ],
  })
    .select("_id name createdAt")
    .sort({ createdAt: 1, _id: 1 })
    .lean()) as unknown as Array<{ _id: mongoose.Types.ObjectId; name: string }>;
  const byName = new Map<string, { _id: mongoose.Types.ObjectId; name: string }>();
  for (const doc of candidates) {
    const key = normalizeExerciseName(doc.name || "");
    if (key && !byName.has(key)) byName.set(key, doc);
  }

  const taken = new Set<string>();
  for (const activity of missing) {
    const match = activity.adoptNames
      .map((name) => byName.get(normalizeExerciseName(name)))
      .find((doc) => doc && !taken.has(String(doc._id)));
    if (match) {
      taken.add(String(match._id));
      try {
        const result = await ExerciseCatalog.updateOne(
          { _id: match._id, $or: [{ activity: { $exists: false } }, { activity: null }] },
          { $set: { activity: activity.key } }
        );
        if (result.modifiedCount > 0) continue;
      } catch (err) {
        // Another run marked an entry for this activity first (the unique index): that one stands.
        if ((err as { code?: number })?.code !== 11000) throw err;
        continue;
      }
    }
    // Checked again just before creating: another run may have adopted or created the entry since
    // this one read the catalog. The unique index on the key stops what this check cannot.
    if (await isMarked(activity.key)) continue;
    await create(activity);
  }

  return findMarked();
}

/** The live (not archived) activity entries, keyed by activity. */
export async function availableCardioActivities(): Promise<Map<ActivityKey, CardioCatalogEntry>> {
  const all = await ensureCardioCatalog();
  return new Map(Array.from(all).filter(([, entry]) => !entry.archived));
}
