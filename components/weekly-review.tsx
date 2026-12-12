"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import type { ReviewData } from "@/lib/review";

const BAND_LABEL: Record<string, string> = {
  dialled_in: "Dialled in",
  solid: "Solid",
  slipping: "Slipping",
  plan_not_problem: "The plan isn't the problem",
};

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

  async function save(applyAdjustment: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStartDate: review.weekStartDate, wins, friction, notes, applyAdjustment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save.");
      setMessage(
        data.appliedKcal
          ? `Saved. New target of ${Math.round(data.appliedKcal)} kcal applied from today.`
          : "Review saved."
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  const { trend, nutrition, energy, training, running, adherence, recommendation, skips } = review;
  const scoreTone =
    adherence.score >= 85 ? "var(--on-target)" : adherence.score >= 55 ? "var(--drift-amber)" : "var(--destructive)";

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

      {/* Adherence — one number */}
      <div className="rounded-md border border-border p-4">
        <p className="text-xs text-muted-foreground">Adherence</p>
        <p className="font-mono text-4xl tabular-nums" style={{ color: scoreTone }}>
          {Math.round(adherence.score)}
        </p>
        <p className="text-sm" style={{ color: scoreTone }}>
          {BAND_LABEL[adherence.band]}
        </p>
        <p className="mt-2 font-mono text-[10px] text-muted-foreground tabular-nums">
          kcal {nutrition.daysOnKcal}/{nutrition.daysWithTarget} · protein {nutrition.daysProteinHit}/
          {nutrition.daysWithTarget} · lifts{" "}
          {/* Nothing is scheduled outside the block, so "3/0" would read as a failure. */}
          {training.sessionsPlanned > 0 ? `${training.sessionsDone}/${training.sessionsPlanned}` : training.sessionsDone}{" "}
          · runs {running.runsDone}/{running.runsPlanned} · weigh-ins {review.weighIns.logged}/7
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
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
        <Stat
          label="Avg intake"
          value={nutrition.avgKcal !== null ? `${Math.round(nutrition.avgKcal)}` : "—"}
          hint={
            nutrition.avgProteinG !== null
              ? `${Math.round(nutrition.avgProteinG)}g protein · ${nutrition.daysLogged} days logged`
              : "nothing logged"
          }
        />
        <Stat
          label="Adaptive TDEE"
          value={energy.adaptiveTdee !== null ? `${Math.round(energy.adaptiveTdee)}` : "—"}
          hint={
            energy.adaptiveTdee !== null
              ? `static ${Math.round(energy.staticTdee)}${energy.diverged ? " · diverged" : ""}${
                  energy.estimateDaysExcluded > 0 ? ` · ${energy.estimateDaysExcluded} est. days excluded` : ""
                }`
              : energy.estimateDaysExcluded > 0
                ? `needs 14 logged days · ${energy.estimateDaysExcluded} excluded as estimates`
                : "needs 14 days of logging"
          }
          tone={energy.diverged ? "var(--drift-amber)" : undefined}
        />
        <Stat
          label="Hard sets"
          value={String(training.hardSets)}
          hint={`${training.sessionsDone} sessions${training.skipped > 0 ? ` · ${training.skipped} skipped` : ""}`}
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
          label="Streaks"
          value={`${review.diaryStreak.current}d`}
          hint={`diary · best ${review.diaryStreak.longest}d · weigh-ins ${review.weighIns.streak.current}d`}
        />
      </div>

      {/* Guardrail flags — red means stop, amber means drift */}
      {energy.diverged && energy.divergenceKcal !== null && (
        <p className="rounded-md border p-2 text-xs" style={{ borderColor: "var(--drift-amber)", color: "var(--drift-amber)" }}>
          Adaptive and static TDEE differ by {Math.round(Math.abs(energy.divergenceKcal))} kcal. That usually means
          logging has drifted, not that metabolism has.
        </p>
      )}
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
          e1RM falling on {training.fatigueFlagged.map((f) => f.exerciseName).join(", ")} while trend weight drops. On a
          to-failure programme in a deficit that&apos;s the earliest honest signal the deficit, sleep or running is too
          much.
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

      {/* Next week's running */}
      <div className="rounded-md border border-border p-3">
        <p className="text-sm font-medium">Next week&apos;s running</p>
        <p className="font-mono text-lg tabular-nums" style={{ color: "var(--on-target)" }}>
          {running.nextWeek.suggestedKm.toFixed(1)} km
        </p>
        <p className="text-xs text-muted-foreground">{running.nextWeek.reason}</p>
      </div>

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

      {/* Recommendation */}
      {recommendation && (
        <div className="flex flex-col gap-2 rounded-md border p-3" style={{ borderColor: "var(--on-target)" }}>
          <p className="text-sm font-medium">Recommendation</p>
          <p className="text-xs text-muted-foreground">{recommendation.message}</p>
          {recommendation.deltaKcal !== 0 && recommendation.proposedKcal !== null && (
            <p className="font-mono text-sm tabular-nums">
              {Math.round(recommendation.currentKcal ?? 0)} → {Math.round(recommendation.proposedKcal)} kcal
            </p>
          )}
          {review.saved?.adjustmentApplied && (
            <p className="text-xs" style={{ color: "var(--on-target)" }}>
              Adjustment already applied for this week.
            </p>
          )}
        </div>
      )}

      {message && <p className="text-xs text-muted-foreground">{message}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void save(false)}
          className="min-h-12 flex-1 rounded-md border border-border text-sm disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          {busy ? "Saving…" : "Save review"}
        </button>
        <button
          type="button"
          disabled={busy || !recommendation || recommendation.deltaKcal === 0}
          onClick={() => void save(true)}
          className="min-h-12 flex-1 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
          style={{ touchAction: "manipulation" }}
        >
          Apply adjustment
        </button>
      </div>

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
