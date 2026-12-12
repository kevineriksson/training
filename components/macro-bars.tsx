import type { Macros } from "@/lib/nutrition";

interface MacroBarsProps {
  consumed: Macros;
  target: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  dayType?: "training" | "rest";
  compact?: boolean;
}

interface Row {
  label: string;
  consumed: number;
  target: number;
  unit: string;
  emphasis: boolean;
}

/** kcal and protein are rendered largest on purpose: they're the two numbers that answer
 * "where am I on food today", and protein is what protects muscle in a deficit. */
export function MacroBars({ consumed, target, dayType, compact = false }: MacroBarsProps) {
  if (!target) {
    return (
      <div className="rounded-md border border-border p-4 text-sm text-muted-foreground">
        No macro target set yet.{" "}
        <a href="/food/targets" className="underline underline-offset-2">
          Set one
        </a>{" "}
        to see what&apos;s left today.
      </div>
    );
  }

  const rows: Row[] = [
    { label: "kcal", consumed: consumed.kcal, target: target.kcal, unit: "", emphasis: true },
    { label: "Protein", consumed: consumed.proteinG, target: target.proteinG, unit: "g", emphasis: true },
    { label: "Carbs", consumed: consumed.carbsG, target: target.carbsG, unit: "g", emphasis: false },
    { label: "Fat", consumed: consumed.fatG, target: target.fatG, unit: "g", emphasis: false },
  ];

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      {!compact && (
        <div className="flex items-baseline justify-between">
          <p className="text-xs text-muted-foreground">Remaining today</p>
          {dayType && (
            <p className="text-xs text-muted-foreground">{dayType === "training" ? "Training day" : "Rest day"}</p>
          )}
        </div>
      )}

      {rows.map((row) => {
        const remaining = row.target - row.consumed;
        const pct = row.target > 0 ? Math.min(100, (row.consumed / row.target) * 100) : 0;
        const over = remaining < 0;
        // Protein is the one macro where going over is fine, so it never reads as drift.
        const isProtein = row.label === "Protein";
        const barColour = over && !isProtein ? "var(--drift-amber)" : "var(--on-target)";

        return (
          <div key={row.label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between">
              <span className={row.emphasis ? "text-sm font-medium" : "text-xs text-muted-foreground"}>
                {row.label}
              </span>
              <span
                className={`font-mono tabular-nums ${row.emphasis ? "text-xl" : "text-sm text-muted-foreground"}`}
                style={over && !isProtein ? { color: "var(--drift-amber)" } : undefined}
              >
                {Math.round(remaining)}
                {row.unit} left
              </span>
            </div>
            <div className={`w-full overflow-hidden rounded-full bg-secondary ${row.emphasis ? "h-2.5" : "h-1.5"}`}>
              <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: barColour }} />
            </div>
            <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
              {Math.round(row.consumed)} / {Math.round(row.target)}
              {row.unit}
            </p>
          </div>
        );
      })}
    </div>
  );
}
