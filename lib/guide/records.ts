import "server-only";
import { getDb } from "@/lib/db/mongoose";
import User from "@/lib/db/models/User";

/**
 * A cheap read of what the guide has stored for a user (no detectors): the
 * ids already done or skipped, and whether it is hidden. Used by pages that
 * report a visit step and by Settings' show/hide row.
 */
export async function getGuideRecords(userId: string): Promise<{ hidden: boolean; recorded: string[] }> {
  await getDb();
  const user = await User.findById(userId).select("guide.steps.id guide.hiddenAt").lean<{
    guide?: { steps?: Array<{ id: string }>; hiddenAt?: Date | null };
  }>();
  return {
    hidden: Boolean(user?.guide?.hiddenAt),
    recorded: (user?.guide?.steps ?? []).map((step) => step.id),
  };
}
