import { format, parseISO } from "date-fns";
import type { TrainingWeek } from "@/lib/consistency";

const STATUS_COLOR: Record<TrainingWeek["status"], string> = {
  hit: "var(--on-target)",
  open: "var(--foreground)",
  missed: "var(--drift-amber)",
  none: "var(--muted-foreground)",
};

/** One segment per planned session, filled as they're done. */
export function SessionPips({ done, planned }: { done: number; planned: number }) {
  return (
    <div className="flex gap-1.5" aria-hidden>
      {Array.from({ length: planned }, (_, i) => (
        <span
          key={i}
          className="h-2 flex-1 rounded-full"
          style={{ background: i < done ? "var(--on-target)" : "var(--muted)" }}
        />
      ))}
    </div>
  );
}

/** Sessions done against planned for the last few weeks, oldest on the left. */
export function RecentWeeks({ weeks }: { weeks: TrainingWeek[] }) {
  return (
    <ul className="flex justify-between gap-1">
      {weeks.map((week) => (
        <li key={week.weekStart} className="flex min-w-0 flex-1 flex-col items-center gap-0.5">
          <span className="font-mono text-xs tabular-nums" style={{ color: STATUS_COLOR[week.status] }}>
            {week.planned > 0 ? `${week.done}/${week.planned}` : week.done > 0 ? week.done : "–"}
          </span>
          <span className="text-[10px] whitespace-nowrap text-muted-foreground">
            {format(parseISO(week.weekStart), "d MMM")}
          </span>
        </li>
      ))}
    </ul>
  );
}
