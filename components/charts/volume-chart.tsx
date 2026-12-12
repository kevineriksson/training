"use client";

import { Bar, BarChart, CartesianGrid, Cell, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { classifyVolume, MIN_MAX_VOLUME_BANDS } from "@/lib/volume";

export interface VolumeBar {
  muscle: string;
  label: string;
  hardSets: number;
}

const VERDICT_COLOR = {
  under: "var(--muted-foreground)",
  in_band: "var(--on-target)",
  over: "var(--drift-amber)",
} as const;

export function VolumeChart({ bars }: { bars: VolumeBar[] }) {
  const [bandLow, bandHigh] = MIN_MAX_VOLUME_BANDS.low;
  const max = Math.max(bandHigh + 2, ...bars.map((b) => b.hardSets + 1));
  // Give every bar room for its own label — Recharts silently drops alternate ticks when cramped.
  const height = Math.max(160, bars.length * 30 + 40);

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={bars} layout="vertical" margin={{ top: 8, right: 12, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" horizontal={false} />
          {/* The band is the program's own low-volume target, drawn behind the data. */}
          <ReferenceArea x1={bandLow} x2={bandHigh} fill="var(--on-target)" fillOpacity={0.1} stroke="none" />
          <XAxis
            type="number"
            domain={[0, max]}
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
            stroke="var(--border)"
          />
          <YAxis
            type="category"
            dataKey="label"
            tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
            stroke="var(--border)"
            width={78}
            interval={0}
          />
          <Tooltip
            cursor={{ fill: "var(--secondary)", fillOpacity: 0.3 }}
            contentStyle={{
              background: "var(--background)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              fontSize: 12,
            }}
            labelStyle={{ color: "var(--muted-foreground)" }}
            formatter={(value) => [`${Number(value)} hard sets`, "This week"]}
          />
          <Bar dataKey="hardSets" isAnimationActive={false} radius={[0, 2, 2, 0]}>
            {bars.map((bar) => (
              <Cell key={bar.muscle} fill={VERDICT_COLOR[classifyVolume(bar.hardSets)]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
