import { format } from "date-fns";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { computeTrendWeight } from "@/lib/formulas";
import { getTodaysProgramDay, estimateSessionMinutes, programWeekShape } from "@/lib/session-day";
import { daysLeftInWeek, mondayOf, recentTrainingWeeks, weekStreak } from "@/lib/consistency";
import { trainingSessionDates } from "@/lib/training-log";
import { RecentWeeks, SessionPips } from "@/components/training-consistency";

const RECENT_WEEKS = 6;
const STREAK_WEEKS = 52;

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const today = format(new Date(), "yyyy-MM-dd");
  const [todaysDay, weighIns, trainingDates, shape] = await Promise.all([
    getTodaysProgramDay(),
    prisma.weighIn.findMany({ orderBy: { date: "asc" } }),
    trainingSessionDates(),
    programWeekShape(),
  ]);

  const weeks = recentTrainingWeeks(mondayOf(today), STREAK_WEEKS, trainingDates, shape, today);
  const thisWeek = weeks[weeks.length - 1];
  const streak = weekStreak(weeks);
  const sessionsLeft = Math.max(0, thisWeek.planned - thisWeek.done);
  const daysLeft = daysLeftInWeek(thisWeek.weekStart, today, trainingDates.includes(today));

  const trend = computeTrendWeight(weighIns.map((w) => ({ date: w.date, weightKg: w.weightKg })));
  const latest = trend[trend.length - 1];
  const sevenDaysAgo = trend.length >= 2 ? trend[Math.max(0, trend.length - 8)] : null;
  const delta = latest && sevenDaysAgo ? latest.trendKg - sevenDaysAgo.trendKg : null;

  return (
    <div className="flex flex-col gap-6 p-4 pb-24">
      <div>
        <p className="text-sm text-muted-foreground">{format(new Date(), "EEEE, d MMMM")}</p>
        <h1 className="text-xl font-semibold">Today</h1>
      </div>

      {/* This week's sessions. Counted per week, not per weekday: which days you train is up to you. */}
      {thisWeek.planned > 0 && (
        <div className="flex flex-col gap-3 rounded-md border border-border p-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs text-muted-foreground">This week</p>
              <p className="text-3xl font-semibold tabular-nums">
                {thisWeek.done} of {thisWeek.planned}
                <span className="ml-2 text-base font-normal text-muted-foreground">sessions</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Week streak</p>
              <p className="font-mono text-xl tabular-nums">{streak.current}</p>
            </div>
          </div>
          <SessionPips done={thisWeek.done} planned={thisWeek.planned} />
          <p
            className="text-sm"
            style={{ color: thisWeek.status === "hit" ? "var(--on-target)" : "var(--muted-foreground)" }}
          >
            {thisWeek.status === "hit"
              ? "Every planned session done this week."
              : `${sessionsLeft} to go · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left this week`}
          </p>
          <RecentWeeks weeks={weeks.slice(-RECENT_WEEKS)} />
        </div>
      )}

      {/* Today's session */}
      {todaysDay.status === "no_program" && (
        <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
          No program imported yet.{" "}
          <Link href="/settings/import" className="underline underline-offset-2">
            Import your Min-Max spreadsheet
          </Link>{" "}
          to see today&apos;s session.
        </div>
      )}
      {todaysDay.status === "not_started" && (
        <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
          {todaysDay.program.name} starts in {todaysDay.daysUntilStart} day
          {todaysDay.daysUntilStart === 1 ? "" : "s"} ({todaysDay.program.startDate}).
        </div>
      )}
      {todaysDay.status === "finished" && (
        <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
          {todaysDay.program.name} is complete — all {todaysDay.program.weeksTotal} weeks done.
        </div>
      )}
      {todaysDay.status === "found" && (
        <div className="rounded-md border border-border p-4">
          {todaysDay.completedToday && (
            <p className="mb-2 text-sm" style={{ color: "var(--on-target)" }}>
              ✓ {todaysDay.completedToday.label} done today. Next up:
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Week {todaysDay.day.programWeek.weekNumber}
            {todaysDay.day.programWeek.isDeloadWeek ? " · Deload" : ""}
            {todaysDay.day.programWeek.isIntroWeek ? " · Intro" : ""}
          </p>
          <p className="text-lg font-semibold">{todaysDay.day.label}</p>
          {todaysDay.day.isRestDay ? (
            <p className="mt-1 text-sm text-muted-foreground">Rest day.</p>
          ) : (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                {todaysDay.day.prescriptions.length} exercises · ~{estimateSessionMinutes(todaysDay.day.prescriptions)} min
              </p>
              <Link
                href="/train/session"
                className="mt-3 flex min-h-12 items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground"
                style={{ touchAction: "manipulation" }}
              >
                Start session
              </Link>
            </>
          )}
        </div>
      )}

      {/* Bodyweight is context, not the goal — one line, below the training. */}
      <Link
        href="/body"
        className="flex min-h-12 items-center justify-between gap-4 rounded-md border border-border px-4 py-2 text-sm"
        style={{ touchAction: "manipulation" }}
      >
        <span className="text-muted-foreground">{latest ? "Trend weight" : "No weigh-ins yet"}</span>
        {latest ? (
          <span className="font-mono tabular-nums">
            {latest.trendKg.toFixed(1)} kg
            {delta !== null && (
              <span className="ml-2 text-xs text-muted-foreground">
                {delta > 0 ? "+" : ""}
                {delta.toFixed(1)} over ~7 days
              </span>
            )}
          </span>
        ) : (
          <span>Log one →</span>
        )}
      </Link>
    </div>
  );
}
