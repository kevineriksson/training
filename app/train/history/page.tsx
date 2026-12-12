import Link from "next/link";
import { format, parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";
import { computeTrendWeight, fatigueFlag } from "@/lib/formulas";
import { E1rmChart, type E1rmPoint } from "@/components/charts/e1rm-chart";

export const dynamic = "force-dynamic";

const MAIN_LIFT_PATTERN = /incline press|squat|rdl|leg press|chest press|pulldown|row|pull-up/i;

export default async function HistoryPage() {
  const [sessions, setLogs, prs, weighIns] = await Promise.all([
    prisma.workoutSession.findMany({ orderBy: { date: "desc" }, include: { programDay: true } }),
    prisma.setLog.findMany({ where: { isWarmup: false }, include: { exercise: true, session: true } }),
    prisma.personalRecord.findMany({ orderBy: { date: "desc" }, take: 20, include: { exercise: true } }),
    prisma.weighIn.findMany({ orderBy: { date: "asc" } }),
  ]);

  if (sessions.length === 0) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <h1 className="text-xl font-semibold">History</h1>
        <p className="text-sm text-muted-foreground">
          No sessions logged yet. Charts fill in as you train.
        </p>
        <Link href="/train/session" className="text-sm underline underline-offset-2">
          Log today&apos;s session →
        </Link>
      </div>
    );
  }

  // Best e1RM per exercise per session date — the session max is what the chart tracks.
  const byExercise = new Map<string, { name: string; points: Map<string, number> }>();
  for (const log of setLogs) {
    if (log.e1rm === null) continue;
    const entry = byExercise.get(log.exerciseId) ?? { name: log.exercise.name, points: new Map() };
    const date = log.session.date;
    entry.points.set(date, Math.max(entry.points.get(date) ?? 0, log.e1rm));
    byExercise.set(log.exerciseId, entry);
  }

  const trend = computeTrendWeight(weighIns.map((w) => ({ date: w.date, weightKg: w.weightKg })));
  const trendDelta =
    trend.length >= 2 ? trend[trend.length - 1].trendKg - trend[Math.max(0, trend.length - 8)].trendKg : 0;

  const charts = [...byExercise.entries()]
    .map(([exerciseId, entry]) => {
      const points: E1rmPoint[] = [...entry.points.entries()]
        .map(([date, e1rm]) => ({ date, e1rm }))
        .sort((a, b) => a.date.localeCompare(b.date));

      const lastThree = points.slice(-3).map((p) => p.e1rm);
      const flagged =
        lastThree.length === 3 && fatigueFlag(lastThree as [number, number, number], trendDelta);

      return { exerciseId, name: entry.name, points, flagged, isMainLift: MAIN_LIFT_PATTERN.test(entry.name) };
    })
    .filter((c) => c.points.length >= 2)
    .sort((a, b) => Number(b.isMainLift) - Number(a.isMainLift) || a.name.localeCompare(b.name));

  return (
    <div className="flex flex-col gap-6 p-4 pb-24">
      <h1 className="text-xl font-semibold">History</h1>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">Sessions</p>
          <p className="font-mono text-xl tabular-nums">{sessions.filter((s) => !s.wasSkipped).length}</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">Hard sets</p>
          <p className="font-mono text-xl tabular-nums">{setLogs.length}</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-xs text-muted-foreground">Skipped</p>
          <p className="font-mono text-xl tabular-nums">{sessions.filter((s) => s.wasSkipped).length}</p>
        </div>
      </div>

      {charts.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-sm font-medium text-muted-foreground">Estimated 1RM over time</h2>
          {charts.map((chart) => (
            <div key={chart.exerciseId} className="rounded-md border border-border p-3">
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-medium">{chart.name}</p>
                <p className="font-mono text-xs tabular-nums text-muted-foreground">
                  {chart.points[chart.points.length - 1].e1rm.toFixed(1)} kg
                </p>
              </div>
              {chart.flagged && (
                <p className="mt-1 text-xs" style={{ color: "var(--destructive)" }}>
                  e1RM down &gt;5% across two weeks while weight is dropping — check sleep, deficit, and running load.
                </p>
              )}
              <E1rmChart points={chart.points} />
            </div>
          ))}
        </section>
      )}

      {prs.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">Recent PRs</h2>
          <ul className="flex flex-col">
            {prs.map((pr) => (
              <li key={pr.id} className="flex items-baseline justify-between border-b border-border py-2 text-sm">
                <span>{pr.exercise.name}</span>
                <span className="text-xs text-muted-foreground">
                  {pr.kind === "E1RM" ? "e1RM" : pr.kind === "WEIGHT_FOR_REPS" ? `${pr.reps} reps` : "volume"}
                </span>
                <span className="font-mono tabular-nums" style={{ color: "var(--drift-amber)" }}>
                  {pr.value.toFixed(1)} kg
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">Sessions</h2>
        <ul className="flex flex-col">
          {sessions.slice(0, 20).map((session) => (
            <li key={session.id} className="flex items-baseline justify-between border-b border-border py-2 text-sm">
              <span className="text-muted-foreground">{format(parseISO(session.date), "d MMM")}</span>
              <span>{session.programDay?.label ?? "Session"}</span>
              {session.wasSkipped ? (
                <span className="text-xs" style={{ color: "var(--drift-amber)" }}>
                  skipped · {session.skipReason}
                </span>
              ) : (
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {setLogs.filter((s) => s.sessionId === session.id).length} sets
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
