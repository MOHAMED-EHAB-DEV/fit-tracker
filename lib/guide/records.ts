import "server-only";
import { getDb } from "@/lib/db/mongoose";
import User from "@/lib/db/models/User";

/**
 * A cheap read of what the guide has stored for a user (no detectors): the
 * ids already done or skipped, and whether it is hidden. Used by pages that
 * report a visit step and by Settings' show/hide row.
 *
 * The guide is an extra, so this never throws: if the read fails, `recorded`
 * is null (unknown) and the page renders without reporting a visit.
 */
export async function getGuideRecords(userId: string): Promise<{ hidden: boolean; recorded: string[] | null }> {
  try {
    await getDb();
    const user = await User.findById(userId).select("guide.steps.id guide.hiddenAt").lean<{
      guide?: { steps?: Array<{ id: string }>; hiddenAt?: Date | null };
    }>();
    return {
      hidden: Boolean(user?.guide?.hiddenAt),
      recorded: (user?.guide?.steps ?? []).map((step) => step.id),
    };
  } catch (err) {
    console.error("[guide] could not read the stored guide state", err);
    return { hidden: false, recorded: null };
  }
}
