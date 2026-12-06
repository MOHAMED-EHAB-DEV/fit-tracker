import type { Metadata } from "next";
import { requirePageSession } from "@/lib/auth/session";
import { localDateString, weekDatesOf } from "@/lib/time";
import { listRecentPrSets } from "@/lib/workouts/records";
import { getWeekOverview, listSessions } from "@/lib/workouts/sessions";
import { HistoryList } from "@/components/workout/HistoryList";
import { TrainNav } from "@/components/workout/TrainNav";
import { WeekInsights } from "@/components/workout/WeekInsights";
import { GuideVisit } from "@/components/guide/GuideVisit";
import { isVisitPending } from "@/lib/guide/links";
import { getGuideRecords } from "@/lib/guide/records";

export const metadata: Metadata = {
  title: "Workout history",
  description: "This week's training and every workout you have finished.",
};

export default async function WorkoutHistoryPage() {
  const session = await requirePageSession();
  const today = localDateString(new Date(), session.timezone);

  const [{ sessions, nextCursor }, week, recentRecords, guide] = await Promise.all([
    listSessions(session.userId, { limit: 20 }),
    getWeekOverview(session.userId, weekDatesOf(today, session.weekStartDay)),
    listRecentPrSets(session.userId, 5),
    getGuideRecords(session.userId),
  ]);

  // Before the first finished workout, History is only its empty state (weekly
  // totals and records would all be zero).
  const hasHistory = sessions.length > 0;

  return (
    <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
      <div className="lg:col-span-2">
        <GuideVisit step="history" pending={isVisitPending(guide.recorded, "history")} />
        <TrainNav current="history" />
      </div>
      {hasHistory ? (
        <>
          <WeekInsights
            setsByMuscleGroup={week.setsByMuscleGroup}
            volumeKg={week.volumeKg}
            cardioSec={week.cardioSec}
            distanceM={week.distanceM}
            workoutCount={week.sessions.length}
            recentRecords={recentRecords}
            unit={session.weightUnit}
            today={today}
            timezone={session.timezone}
          />
          <HistoryList initialSessions={sessions} initialCursor={nextCursor} />
        </>
      ) : (
        <div className="lg:col-span-2">
          <HistoryList initialSessions={sessions} initialCursor={nextCursor} />
        </div>
      )}
    </div>
  );
}
