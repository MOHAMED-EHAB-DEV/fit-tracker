import type { Metadata } from "next";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { GuideVisit } from "@/components/guide/GuideVisit";
import { requirePageSession } from "@/lib/auth/session";
import { isVisitPending } from "@/lib/guide/links";
import { getGuideRecords } from "@/lib/guide/records";

export const metadata: Metadata = {
  title: "Settings",
  description: "Your profile, daily targets, units and account.",
};

/** The signed-in user comes from the app layout's provider; only the guide's stored state is read here. */
export default async function SettingsPage() {
  const session = await requirePageSession();
  const guide = await getGuideRecords(session.userId);
  return (
    <>
      <GuideVisit step="settings" pending={isVisitPending(guide.recorded, "settings")} />
      <SettingsClient guideHidden={guide.hidden} />
    </>
  );
}
