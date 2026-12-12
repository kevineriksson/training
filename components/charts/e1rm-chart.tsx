"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format, parseISO } from "date-fns";

export interface E1rmPoint {
  date: string;
  e1rm: number;
}

export function E1rmChart({ points }: { points: E1rmPoint[] }) {
  const data = points.map((p) => ({ ...p, label: format(parseISO(p.date), "d MMM") }));
  const values = points.map((p) => p.e1rm);
  const min = Math.floor(Math.min(...values) - 2);
  const max = Math.ceil(Math.max(...values) + 2);

  return (
    <div className="h-40 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
            stroke="var(--border)"
            minTickGap={20}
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
            formatter={(value) => [`${Number(value).toFixed(1)} kg`, "e1RM"]}
          />
          <Line
            type="monotone"
            dataKey="e1rm"
            stroke="var(--on-target)"
            strokeWidth={2}
            dot={{ r: 2, fill: "var(--on-target)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
