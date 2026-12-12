import { format } from "date-fns";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { computeTrendWeight } from "@/lib/formulas";
import { getTodaysProgramDay, estimateSessionMinutes } from "@/lib/session-day";
import { diaryForDate, targetsForDate } from "@/lib/nutrition-day";
import { MacroBars } from "@/components/macro-bars";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const today = format(new Date(), "yyyy-MM-dd");
  const [todaysDay, weighIns, diary, targets] = await Promise.all([
    getTodaysProgramDay(),
    prisma.weighIn.findMany({ orderBy: { date: "asc" } }),
    diaryForDate(today),
    targetsForDate(today),
  ]);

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
              <Link href="/train/session" className="mt-3 inline-block text-sm underline underline-offset-2">
                Start session →
              </Link>
            </>
          )}
        </div>
      )}

      {/* Trend weight */}
      {latest ? (
        <div className="rounded-md border border-border p-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs text-muted-foreground">Trend weight</p>
              <p className="font-mono text-2xl tabular-nums">{latest.trendKg.toFixed(1)} kg</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Last weigh-in · {latest.date.slice(5)}</p>
              <p className="font-mono text-lg tabular-nums">{latest.weightKg.toFixed(1)} kg</p>
            </div>
          </div>
          {delta !== null && (
            <p className="text-sm" style={{ color: delta <= 0 ? "var(--on-target)" : "var(--drift-amber)" }}>
              {delta > 0 ? "+" : ""}
              {delta.toFixed(1)} kg over ~7 days
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
          No weigh-ins yet.{" "}
          <Link href="/body" className="underline underline-offset-2">
            Log this morning&apos;s
          </Link>{" "}
          to start the trend line.
        </div>
      )}

      {/* Remaining macros — the "where am I on food today" question */}
      <MacroBars consumed={diary.totals} target={targets.effective} dayType={targets.dayType} />
      <Link href="/food" className="-mt-3 self-start text-sm underline underline-offset-2">
        Open diary →
      </Link>

      {/* Adherence — arrives Phase 5 */}
      <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
        Weekly adherence score arrives once nutrition and session logging are live (Phase 5).
      </div>
    </div>
  );
}
