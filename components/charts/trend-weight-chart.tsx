"use client";

import {
  Area,
  CartesianGrid,
  Line,
  ComposedChart,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { differenceInCalendarDays, format, parseISO } from "date-fns";

export interface TrendChartPoint {
  date: string;
  weightKg: number;
  trendKg: number;
  breaksLine: boolean;
}

interface TrendWeightChartProps {
  points: TrendChartPoint[];
  /** Target weekly loss as a fraction of bodyweight — the §7.4 guardrail band. */
  targetLossRate?: { low: number; high: number } | null;
}

export function TrendWeightChart({ points, targetLossRate }: TrendWeightChartProps) {
  const start = points[0];

  const data = points.map((p) => {
    const weeksElapsed = differenceInCalendarDays(parseISO(p.date), parseISO(start.date)) / 7;
    // The band is a corridor that descends over time, not a flat line — losing at the target
    // rate means tracking down the middle of it, so it has to slope.
    const band = targetLossRate
      ? ([
          start.trendKg - start.trendKg * targetLossRate.high * weeksElapsed,
          start.trendKg - start.trendKg * targetLossRate.low * weeksElapsed,
        ] as [number, number])
      : undefined;
    return {
      ...p,
      label: format(parseISO(p.date), "d MMM"),
      // A gap longer than 3 days should read as missing data, not a straight line through it.
      trendSegment: p.breaksLine ? null : p.trendKg,
      band,
    };
  });

  const weights = points.flatMap((p) => [p.weightKg, p.trendKg]);
  const bandValues = data.flatMap((d) => d.band ?? []);
  const min = Math.floor(Math.min(...weights, ...bandValues) - 1);
  const max = Math.ceil(Math.max(...weights, ...bandValues) + 1);

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
          {targetLossRate && (
            <Area
              dataKey="band"
              fill="var(--on-target)"
              fillOpacity={0.1}
              stroke="none"
              isAnimationActive={false}
              activeDot={false}
            />
          )}
          <XAxis
            dataKey="label"
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
            stroke="var(--border)"
            minTickGap={24}
          />
          <YAxis
            domain={[min, max]}
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
            stroke="var(--border)"
            width={44}
          />
          <Tooltip
            contentStyle={{
              background: "var(--background)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontSize: 12,
            }}
            labelStyle={{ color: "var(--muted-foreground)" }}
            formatter={(value, name) => {
              if (name === "band" || !Number.isFinite(value)) return [];
              return [`${(value as number).toFixed(1)} kg`, name === "trendSegment" ? "Trend" : "Raw"];
            }}
          />
          <Scatter dataKey="weightKg" fill="var(--muted-foreground)" fillOpacity={0.35} shape="circle" />
          <Line
            type="monotone"
            dataKey="trendSegment"
            stroke="var(--on-target)"
            strokeWidth={2}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
