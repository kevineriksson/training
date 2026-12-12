import { format, parseISO, subDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import { acwr, classifyAcwr, hrMax, karvonenTargetHr } from "@/lib/formulas";
import { PROFILE } from "@/lib/nutrition-day";
import { HR_REST_BPM, weekStartFor } from "@/lib/review";
import { RunsManager } from "@/components/runs-manager";

export const dynamic = "force-dynamic";

export default async function RunsPage() {
  const runs = await prisma.run.findMany({ orderBy: { date: "desc" }, take: 60 });

  const today = format(new Date(), "yyyy-MM-dd");
  const thisWeekStart = weekStartFor(today);
  const thisWeekKm =
    runs.filter((r) => !r.wasSkipped && r.date >= thisWeekStart).reduce((sum, r) => sum + r.distanceM, 0) / 1000;

  const priorWeeks: number[] = [];
  for (let w = 1; w <= 4; w++) {
    const start = format(subDays(parseISO(thisWeekStart), w * 7), "yyyy-MM-dd");
    const end = format(subDays(parseISO(thisWeekStart), (w - 1) * 7 + 1), "yyyy-MM-dd");
    priorWeeks.push(
      runs.filter((r) => !r.wasSkipped && r.date >= start && r.date <= end).reduce((sum, r) => sum + r.distanceM, 0) /
        1000
    );
  }

  const acwrValue = acwr(thisWeekKm, priorWeeks);
  const max = hrMax(PROFILE.age);

  return (
    <RunsManager
      runs={runs.map((r) => ({
        id: r.id,
        date: r.date,
        type: r.type,
        distanceM: r.distanceM,
        durationS: r.durationS,
        avgHr: r.avgHr,
        rpe: r.rpe,
        shoes: r.shoes,
        paceSecPerKm: r.paceSecPerKm,
        estKcal: r.estKcal,
        wasSkipped: r.wasSkipped,
        skipReason: r.skipReason,
      }))}
      thisWeekKm={thisWeekKm}
      acwr={acwrValue}
      acwrBand={acwrValue !== null ? classifyAcwr(acwrValue) : null}
      zone2={{
        low: Math.round(karvonenTargetHr(max, HR_REST_BPM, 0.6)),
        high: Math.round(karvonenTargetHr(max, HR_REST_BPM, 0.7)),
      }}
    />
  );
}
