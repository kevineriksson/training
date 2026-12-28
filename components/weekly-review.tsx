"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { RecentWeeks, SessionPips } from "@/components/training-consistency";
import type { ReviewData } from "@/lib/review";

const WEEKDAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-mono text-xl tabular-nums" style={tone ? { color: tone } : undefined}>
        {value}
      </p>
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function WeeklyReview({
  review,
  lossBand,
  previousWeek,
  nextWeek,
}: {
  review: ReviewData;
  lossBand: { low: number; high: number };
  previousWeek: string;
  nextWeek: string;
}) {
  const router = useRouter();
  const [wins, setWins] = useState(review.saved?.wins ?? "");
  const [friction, setFriction] = useState(review.saved?.friction ?? "");
  const [notes, setNotes] = useState(review.saved?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStartDate: review.weekStartDate, wins, friction, notes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save.");
      setMessage("Review saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  const { trend, consistency, training, running, skips } = review;
  const { week, score, recentWeeks, streak } = consistency;
  const scoreTone =
    week.status === "hit" ? "var(--on-target)" : week.status === "missed" ? "var(--drift-amber)" : undefined;
  const left = week.planned - week.done;
  const weekSummary = {
    hit: "Every planned session done",
    open: `${left} session${left === 1 ? "" : "s"} to go`,
    missed: `${left} session${left === 1 ? "" : "s"} short`,
    none: "No sessions planned this week",
  }[week.status];

  return (
    <div className="flex flex-col gap-4 p-4 pb-24">
      <div className="flex items-center justify-between">
        <Link
          href={`/review?week=${previousWeek}`}
          className="min-h-12 rounded-md border border-border px-3 py-2 text-sm"
          style={{ touchAction: "manipulation" }}
        >
          ←
        </Link>
        <div className="text-center">
          <h1 className="text-lg font-semibold">Week of {format(parseISO(review.weekStartDate), "d MMM")}</h1>
          <p className="text-xs text-muted-foreground">The Sunday ritual</p>
        </div>
        <Link
          href={`/review?week=${nextWeek}`}
          className="min-h-12 rounded-md border border-border px-3 py-2 text-sm"
          style={{ touchAction: "manipulation" }}
        >
          →
        </Link>
      </div>

      {/* Training consistency — the one number this app is about */}
      <div className="flex flex-col gap-3 rounded-md border border-border p-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs text-muted-foreground">Training consistency</p>
            <p className="font-mono text-4xl tabular-nums" style={{ color: scoreTone }}>
              {score !== null ? `${Math.round(score)}%` : "—"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Sessions</p>
            <p className="font-mono text-xl tabular-nums">
              {week.planned > 0 ? `${week.done}/${week.planned}` : week.done}
            </p>
          </div>
        </div>
        {week.planned > 0 && <SessionPips done={week.done} planned={week.planned} />}
        <p className="text-sm" style={{ color: scoreTone }}>
          {weekSummary}
        </p>
        <RecentWeeks weeks={recentWeeks} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Stat
          label="Week streak"
          value={`${streak.current}`}
          hint={`full weeks in a row · best ${streak.longest}`}
        />
        <Stat
          label="Hard sets"
          value={String(training.hardSets)}
          hint={training.skipped > 0 ? `${training.skipped} skipped` : "working sets this week"}
        />
        <Stat
          label="Running"
          value={`${running.km.toFixed(1)} km`}
          hint={
            running.acwr !== null
              ? `ACWR ${running.acwr.toFixed(2)} (${running.acwrBand})`
              : "no 4-week baseline yet"
          }
          tone={
            running.acwrBand === "red"
              ? "var(--destructive)"
              : running.acwrBand === "amber"
                ? "var(--drift-amber)"
                : undefined
          }
        />
        <Stat
          label="Trend weight"
          value={trend.deltaKg !== null ? `${trend.deltaKg > 0 ? "+" : ""}${trend.deltaKg.toFixed(2)} kg` : "—"}
          hint={
            trend.weeklyPctChange !== null
              ? `${trend.weeklyPctChange.toFixed(2)}%/wk · band ${lossBand.low.toFixed(2)}-${lossBand.high.toFixed(2)} kg`
              : "needs two weigh-ins"
          }
          tone={
            trend.weeklyPctChange === null
              ? undefined
              : Math.abs(trend.weeklyPctChange) > 0.75
                ? "var(--destructive)"
                : Math.abs(trend.weeklyPctChange) < 0.25
                  ? "var(--drift-amber)"
                  : "var(--on-target)"
          }
        />
      </div>

      {/* Guardrail flags — red means stop, amber means drift */}
      {running.tooMuchHard && (
        <p className="rounded-md border p-2 text-xs" style={{ borderColor: "var(--drift-amber)", color: "var(--drift-amber)" }}>
          {Math.round(running.hardShare * 100)}% of running time was Z3+. Running the easy days too hard is the most
          common way to wreck a lifting block with cardio.
        </p>
      )}
      {running.acwrBand === "red" && (
        <p className="rounded-md border p-2 text-xs" style={{ borderColor: "var(--destructive)", color: "var(--destructive)" }}>
          ACWR above 1.5 — running volume has spiked relative to the last four weeks. Pull it back.
        </p>
      )}
      {training.fatigueFlagged.length > 0 && (
        <p className="rounded-md border p-2 text-xs" style={{ borderColor: "var(--destructive)", color: "var(--destructive)" }}>
          e1RM falling on {training.fatigueFlagged.map((f) => f.exerciseName).join(", ")} while trend weight drops.
          That&apos;s the earliest honest sign that recovery isn&apos;t keeping up with the training.
        </p>
      )}

      {/* Main lifts */}
      {training.lifts.length > 0 && (
        <div className="rounded-md border border-border p-3">
          <p className="text-sm font-medium">Main lifts, e1RM across the week</p>
          <ul className="mt-2 flex flex-col gap-1">
            {training.lifts.map((lift) => (
              <li key={lift.exerciseName} className="flex items-baseline justify-between text-sm">
                <span className="min-w-0 flex-1 truncate">{lift.exerciseName}</span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {lift.startE1rm.toFixed(1)} → {lift.endE1rm.toFixed(1)}
                </span>
                <span
                  className="ml-2 w-16 text-right font-mono text-xs tabular-nums"
                  style={{ color: lift.deltaPct >= 0 ? "var(--on-target)" : "var(--drift-amber)" }}
                >
                  {lift.deltaPct > 0 ? "+" : ""}
                  {lift.deltaPct.toFixed(1)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Skip patterns */}
      {(skips.byReason.length > 0 || skips.worstWeekday) && (
        <div className="rounded-md border border-border p-3">
          <p className="text-sm font-medium">Skip patterns, all time</p>
          {skips.worstWeekday && (
            <p className="mt-1 text-xs" style={{ color: "var(--drift-amber)" }}>
              You skip {Math.round(skips.worstWeekday.ratio * 100)}% of {WEEKDAY_NAMES[skips.worstWeekday.weekday]}s (
              {skips.worstWeekday.skipped} of {skips.worstWeekday.planned}).
            </p>
          )}
          {skips.byReason.length > 0 && (
            <p className="mt-1 font-mono text-[10px] text-muted-foreground tabular-nums">
              {skips.byReason.map((r) => `${r.reason} ${r.count}`).join(" · ")}
            </p>
          )}
        </div>
      )}

      {/* Next week's running — only once there's running to build on */}
      {running.km > 0 && (
        <div className="rounded-md border border-border p-3">
          <p className="text-sm font-medium">Next week&apos;s running</p>
          <p className="font-mono text-lg tabular-nums" style={{ color: "var(--on-target)" }}>
            {running.nextWeek.suggestedKm.toFixed(1)} km
          </p>
          <p className="text-xs text-muted-foreground">{running.nextWeek.reason}</p>
        </div>
      )}

      {/* The three questions */}
      <div className="flex flex-col gap-3 rounded-md border border-border p-3">
        <p className="text-sm font-medium">This week</p>
        {(
          [
            ["What worked?", wins, setWins],
            ["What got in the way?", friction, setFriction],
            ["One change for next week", notes, setNotes],
          ] as const
        ).map(([label, value, setter]) => (
          <label key={label} className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{label}</span>
            <textarea
              value={value}
              onChange={(e) => setter(e.target.value)}
              rows={2}
              className="rounded-md border border-input bg-transparent p-2 text-base"
            />
          </label>
        ))}
      </div>

      {message && <p className="text-xs text-muted-foreground">{message}</p>}

      <button
        type="button"
        disabled={busy}
        onClick={() => void save()}
        className="min-h-12 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
        style={{ touchAction: "manipulation" }}
      >
        {busy ? "Saving…" : "Save review"}
      </button>

      <div className="flex gap-2">
        <Link
          href="/train/runs"
          className="flex min-h-12 flex-1 items-center justify-center rounded-md border border-border text-sm"
          style={{ touchAction: "manipulation" }}
        >
          Runs
        </Link>
        <a
          href="/api/export"
          className="flex min-h-12 flex-1 items-center justify-center rounded-md border border-border text-sm"
          style={{ touchAction: "manipulation" }}
        >
          Export data
        </a>
      </div>
    </div>
  );
}
