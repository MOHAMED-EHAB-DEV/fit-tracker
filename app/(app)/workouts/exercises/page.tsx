import type { Metadata } from "next";
import { requirePageSession } from "@/lib/auth/session";
import { ExerciseLibrary } from "@/components/workout/ExerciseLibrary";
import { TrainNav } from "@/components/workout/TrainNav";
import { GuideVisit } from "@/components/guide/GuideVisit";
import { isVisitPending } from "@/lib/guide/links";
import { getGuideRecords } from "@/lib/guide/records";

export const metadata: Metadata = {
  title: "Exercises",
  description: "Search the exercise library, see your records and progress, and manage your own exercises.",
};

export default async function ExercisesPage() {
  const session = await requirePageSession();
  const guide = await getGuideRecords(session.userId);
  return (
    <div className="space-y-3">
      <GuideVisit step="exercises" pending={isVisitPending(guide.recorded, "exercises")} />
      <TrainNav current="exercises" />
      <ExerciseLibrary />
    </div>
  );
}
