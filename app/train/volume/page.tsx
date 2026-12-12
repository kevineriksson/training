import Link from "next/link";
import { startOfWeek, format, parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";
import { MUSCLE_LABELS, MIN_MAX_VOLUME_BANDS, weeklyHardSetsByMuscle, type MuscleGroup } from "@/lib/volume";
import { VolumeChart, type VolumeBar } from "@/components/charts/volume-chart";

export const dynamic = "force-dynamic";

export default async function VolumePage() {
  const setLogs = await prisma.setLog.findMany({
    where: { isWarmup: false },
    include: { exercise: true, session: true },
  });

  if (setLogs.length === 0) {
    return (
      <div className="flex flex-col gap-3 p-4">
        <h1 className="text-xl font-semibold">Volume</h1>
        <p className="text-sm text-muted-foreground">
          No sets logged yet. Weekly hard sets per muscle appear once you start training.
        </p>
        <Link href="/train/session" className="text-sm underline underline-offset-2">
          Log today&apos;s session →
        </Link>
      </div>
    );
  }

  // Weeks start Monday.
  const byWeek = new Map<string, { exerciseName: string; isWarmup: boolean }[]>();
  for (const log of setLogs) {
    const weekStart = format(startOfWeek(parseISO(log.session.date), { weekStartsOn: 1 }), "yyyy-MM-dd");
    const bucket = byWeek.get(weekStart) ?? [];
    bucket.push({ exerciseName: log.exercise.name, isWarmup: log.isWarmup });
    byWeek.set(weekStart, bucket);
  }

  const weeks = [...byWeek.keys()].sort().reverse();
  const currentWeek = weeks[0];
  const counts = weeklyHardSetsByMuscle(byWeek.get(currentWeek)!);

  const bars: VolumeBar[] = (Object.keys(MUSCLE_LABELS) as MuscleGroup[])
    .map((muscle) => ({ muscle, label: MUSCLE_LABELS[muscle], hardSets: counts[muscle] ?? 0 }))
    .filter((bar) => bar.hardSets > 0)
    .sort((a, b) => b.hardSets - a.hardSets);

  const [bandLow, bandHigh] = MIN_MAX_VOLUME_BANDS.low;

  return (
    <div className="flex flex-col gap-6 p-4 pb-24">
      <div>
        <h1 className="text-xl font-semibold">Volume</h1>
        <p className="text-xs text-muted-foreground">Week of {format(parseISO(currentWeek), "d MMM")}</p>
      </div>

      <div className="rounded-md border border-border p-3">
        <VolumeChart bars={bars} />
        <p className="mt-2 text-xs text-muted-foreground">
          Shaded band is {bandLow}&ndash;{bandHigh} hard sets per muscle per week &mdash; the low-volume band this
          program is built around. Green sits in the band, amber is above it, grey is below.
        </p>
      </div>

      {weeks.length > 1 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">Previous weeks</h2>
          <ul className="flex flex-col">
            {weeks.slice(1, 13).map((week) => {
              const weekCounts = weeklyHardSetsByMuscle(byWeek.get(week)!);
              const total = Object.values(weekCounts).reduce((a, b) => a + b, 0);
              return (
                <li key={week} className="flex items-baseline justify-between border-b border-border py-2 text-sm">
                  <span className="text-muted-foreground">{format(parseISO(week), "d MMM")}</span>
                  <span className="font-mono tabular-nums">{total} hard sets</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
