import { prisma } from "@/lib/prisma";
import { computeTrendWeight, classifyRateOfLoss } from "@/lib/formulas";
import { WeighInForm } from "@/components/weigh-in-form";
import { TrendWeightChart } from "@/components/charts/trend-weight-chart";

export const dynamic = "force-dynamic";

export default async function BodyPage() {
  const weighIns = await prisma.weighIn.findMany({ orderBy: { date: "asc" } });
  const trend = computeTrendWeight(weighIns.map((w) => ({ date: w.date, weightKg: w.weightKg })));
  const latest = trend[trend.length - 1];
  const first = trend[0];
  const sevenDaysAgo = trend.length >= 2 ? trend[Math.max(0, trend.length - 8)] : null;
  const delta = latest && sevenDaysAgo ? latest.trendKg - sevenDaysAgo.trendKg : null;

  // §7.4 guardrails: 0.5-0.75% of bodyweight per week.
  const targetLossRate = first ? { low: 0.005, high: 0.0075 } : null;

  const weeklyPctChange = delta && latest ? (delta / latest.trendKg) * 100 : null;
  const rateClass = weeklyPctChange !== null ? classifyRateOfLoss(weeklyPctChange) : null;
  const rateCopy: Record<string, { text: string; color: string }> = {
    too_fast: { text: "Losing faster than the band — worth adding carbs back", color: "var(--destructive)" },
    in_band: { text: "In the target band", color: "var(--on-target)" },
    too_slow: { text: "Slower than the band", color: "var(--drift-amber)" },
  };

  return (
    <div className="flex flex-col gap-6 p-4 pb-24">
      <h1 className="text-xl font-semibold">Body</h1>

      {latest ? (
        <div className="flex flex-col gap-3 rounded-md border border-border p-4">
          <div>
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs text-muted-foreground">Trend weight</p>
                <p className="font-mono text-3xl tabular-nums">{latest.trendKg.toFixed(1)} kg</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Last weigh-in · {latest.date.slice(5)}</p>
                <p className="font-mono text-xl tabular-nums">{latest.weightKg.toFixed(1)} kg</p>
              </div>
            </div>
            {delta !== null && (
              <p className="mt-1 text-sm" style={{ color: delta <= 0 ? "var(--on-target)" : "var(--drift-amber)" }}>
                {delta > 0 ? "+" : ""}
                {delta.toFixed(1)} kg over ~7 days
              </p>
            )}
            {rateClass && (
              <p className="mt-1 text-xs" style={{ color: rateCopy[rateClass].color }}>
                {rateCopy[rateClass].text}
              </p>
            )}
          </div>

          {trend.length >= 2 && <TrendWeightChart points={trend} targetLossRate={targetLossRate} />}

          <p className="text-xs text-muted-foreground">
            Line is trend weight; faint dots are raw weigh-ins. The shaded band is where trend weight should sit if
            you&apos;re losing 0.5&ndash;0.75%/week.
          </p>
        </div>
      ) : (
        <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
          No weigh-ins yet. Log this morning&apos;s to start the trend line.
        </div>
      )}

      <WeighInForm recent={weighIns.slice(-3).map((w) => ({ date: w.date, weightKg: w.weightKg }))} />

      {trend.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">History</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {[...trend]
              .reverse()
              .slice(0, 14)
              .map((point) => (
                <li key={point.date} className="flex justify-between border-b border-border py-1.5">
                  <span className="text-muted-foreground">{point.date}</span>
                  <span className="font-mono tabular-nums">{point.weightKg.toFixed(1)} kg</span>
                  <span className="font-mono tabular-nums text-muted-foreground">trend {point.trendKg.toFixed(1)}</span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
