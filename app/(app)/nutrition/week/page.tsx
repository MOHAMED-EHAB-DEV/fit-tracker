import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requirePageUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/mongoose";
import DailyLog from "@/lib/db/models/DailyLog";
import { dailyTargets } from "@/lib/fitness/targets";
import { buildEnergySeries } from "@/lib/dashboard/energy";
import {
  addDays,
  formatDateString,
  isValidDateString,
  localDateString,
  normalizeWeekStart,
  resolveTimeZone,
  weekDatesOf,
} from "@/lib/time";
import { EARLIEST_LOG_DATE } from "@/lib/nutrition/meal-time";
import { EatNav } from "@/components/nutrition/EatNav";
import { EnergyBalanceChart } from "@/components/nutrition/EnergyBalanceChart";
import { META, METRIC_ROW, PlainValue, ROW_LABEL } from "@/components/ui/Metric";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { cn } from "@/lib/utils";
import { GuideVisit } from "@/components/guide/GuideVisit";
import { isVisitPending } from "@/lib/guide/links";
import { getGuideRecords } from "@/lib/guide/records";

export const metadata: Metadata = {
  title: "Eat this week",
  description: "Your week of eating: daily averages, energy balance and each day at a glance.",
};

interface WeekPageProps {
  searchParams: Promise<{ start?: string | string[] }>;
}

/** As the plain date stepper: 44px targets, no bar around them. */
const STEP =
  "grid h-11 w-11 shrink-0 place-items-center rounded-control text-ink-2 transition-colors hover:bg-elevated hover:text-ink";

function average(values: number[]): number | null {
  return values.length > 0 ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

export default async function NutritionWeekPage({ searchParams }: WeekPageProps) {
  const user = await requirePageUser();
  const tz = resolveTimeZone(user.preferences?.timezone);
  const todayStr = localDateString(new Date(), tz);
  const weekStart = normalizeWeekStart(user.preferences?.weekStartDay);
  const currentWeek = weekDatesOf(todayStr, weekStart);

  const { start } = await searchParams;
  const requested = typeof start === "string" && isValidDateString(start) ? start : todayStr;
  const anchor = requested > todayStr ? todayStr : requested < EARLIEST_LOG_DATE ? EARLIEST_LOG_DATE : requested;
  const weekDates = weekDatesOf(anchor, weekStart);
  const isCurrentWeek = weekDates[0] === currentWeek[0];
  const previousStart = addDays(weekDates[0], -7);
  const nextStart = addDays(weekDates[0], 7);

  await getDb();
  const logs = await DailyLog.find({ userId: user._id, dateString: { $in: weekDates } })
    .select("dateString caloriesIn caloriesOut macros steps")
    .lean();

  const targets = dailyTargets(user.fitnessProfile);
  const series = buildEnergySeries({
    weekDates,
    todayDateString: todayStr,
    logs: logs.map((log) => ({
      dateString: log.dateString,
      caloriesIn: log.caloriesIn,
      caloriesOut: log.caloriesOut,
      macros: log.macros,
      steps: log.steps,
    })),
    bmr: targets.bmr,
    tdee: targets.tdee,
    targetCalories: targets.calories || null,
  });

  const logged = series.filter((day) => day.hasFoodData && !day.isFuture);
  const averages = [
    { label: "Calories", value: average(logged.map((day) => day.caloriesIn ?? 0)), unit: "kcal" },
    { label: "Protein", value: average(logged.map((day) => day.protein ?? 0)), unit: "g" },
    { label: "Carbs", value: average(logged.map((day) => day.carbs ?? 0)), unit: "g" },
    { label: "Fat", value: average(logged.map((day) => day.fat ?? 0)), unit: "g" },
  ];
  const range = `${formatDateString(weekDates[0], { month: "short", day: "numeric" })} – ${formatDateString(weekDates[6], {
    month: "short",
    day: "numeric",
  })}`;
  const target = targets.calories || null;
  const guide = await getGuideRecords(String(user._id));

  return (
    <div className="space-y-3">
      <GuideVisit step="eat-week" pending={isVisitPending(guide.recorded, "eat-week")} />
      <EatNav current="week" />

      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:space-y-0">
        <div className="space-y-3">
          <nav aria-label="Choose a week" className="-mx-2 flex h-11 items-center justify-between gap-1">
            {weekDates[0] > EARLIEST_LOG_DATE ? (
              <Link href={`/nutrition/week?start=${previousStart}`} aria-label="Previous week" className={STEP}>
                <ChevronLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            ) : (
              <span className="h-11 w-11" />
            )}
            <p className="flex items-center gap-1.5 text-section font-semibold text-ink">
              <span>{range}</span>
              {isCurrentWeek && <span className="text-[13px] font-medium text-accent">This week</span>}
            </p>
            {isCurrentWeek ? (
              <span className="h-11 w-11" />
            ) : (
              <Link
                href={nextStart >= currentWeek[0] ? "/nutrition/week" : `/nutrition/week?start=${nextStart}`}
                aria-label="Next week"
                className={STEP}
              >
                <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            )}
          </nav>

          <section aria-labelledby="averages-title" className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="flex items-center justify-between gap-3 px-4 py-3.5">
              <h2 id="averages-title" className="text-section font-semibold text-ink">
                Daily average
              </h2>
              <span className={META}>{logged.length} of 7 days logged</span>
            </div>
            {/* With no logged day every row would be a dash: the line above says it. */}
            {logged.length > 0 && (
              <dl className="divide-y divide-line border-t border-line">
                {averages.map((cell) => (
                  <div key={cell.label} className={METRIC_ROW}>
                    <dt className={cn("truncate", ROW_LABEL)}>{cell.label}</dt>
                    <dd className="shrink-0">
                      {cell.value === null ? "—" : <PlainValue value={cell.value.toLocaleString()} unit={cell.unit} />}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </section>

          <EnergyBalanceChart data={series} goal={user.fitnessProfile?.goal ?? null} targetCalories={target} tdee={targets.tdee} />
        </div>

        <section aria-labelledby="days-title" className="space-y-2">
          <SectionHeader id="days-title" size="md" title="Days" />
          <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
            {series.map((day) => {
              const over = target !== null && day.caloriesIn !== null && day.caloriesIn > target;
              const content = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate", ROW_LABEL, day.isFuture && "text-ink-3")}>
                      {day.fullDateLabel}
                      {day.isToday && <span className="ms-1.5 text-[13px] font-medium text-accent">Today</span>}
                    </span>
                    <span className={cn("mt-0.5 block", META)}>
                      {day.isFuture
                        ? "Not yet"
                        : day.hasFoodData
                          ? `P ${day.protein ?? 0} g · C ${day.carbs ?? 0} g · F ${day.fat ?? 0} g`
                          : "Nothing logged"}
                    </span>
                  </span>
                  {/* A day with nothing logged says so in its meta line: no value. */}
                  {!day.isFuture && day.caloriesIn !== null && (
                    <PlainValue
                      className="shrink-0"
                      value={day.caloriesIn.toLocaleString()}
                      goal={target !== null ? target.toLocaleString() : undefined}
                      unit="kcal"
                      tone={over ? "warn" : "ink"}
                    />
                  )}
                  {!day.isFuture && <ChevronRight className="h-4 w-4 shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />}
                </>
              );
              return (
                <li key={day.dateString}>
                  {day.isFuture ? (
                    <div className="flex min-h-16 items-center gap-3 px-4 py-2">{content}</div>
                  ) : (
                    <Link
                      href={day.isToday ? "/nutrition" : `/nutrition?date=${day.dateString}`}
                      className="flex min-h-16 items-center gap-3 px-4 py-2 transition-colors hover:bg-elevated/60 active:bg-elevated"
                    >
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
