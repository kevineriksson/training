import { differenceInCalendarDays, parseISO } from "date-fns";

// ============================================================
// Streaks
// ============================================================

export interface Streak {
  current: number;
  longest: number;
}

/**
 * Counts consecutive days present in `dates`, ending at `today`. A gap breaks the current
 * streak; today being absent doesn't (the day isn't over yet) — the streak is measured from
 * the most recent logged day, so an unlogged today doesn't read as a broken habit until
 * tomorrow.
 */
export function dayStreak(dates: string[], today: string): Streak {
  if (dates.length === 0) return { current: 0, longest: 0 };

  const unique = [...new Set(dates)].sort();
  let longest = 1;
  let run = 1;

  for (let i = 1; i < unique.length; i++) {
    const gap = differenceInCalendarDays(parseISO(unique[i]), parseISO(unique[i - 1]));
    if (gap === 1) {
      run++;
    } else {
      run = 1;
    }
    longest = Math.max(longest, run);
  }

  // The current streak only counts if it reaches today or yesterday.
  const last = unique[unique.length - 1];
  const daysSinceLast = differenceInCalendarDays(parseISO(today), parseISO(last));
  const current = daysSinceLast <= 1 ? run : 0;

  return { current, longest };
}

// ============================================================
// Skip-reason patterns — "you skip 80% of Saturdays" beats any chart (§10.2)
// ============================================================

export interface SkipPattern {
  byReason: { reason: string; count: number }[];
  byWeekday: { weekday: number; skipped: number; planned: number; ratio: number }[];
  worstWeekday: { weekday: number; ratio: number; skipped: number; planned: number } | null;
}

const MIN_SESSIONS_FOR_PATTERN = 3;

export function skipPatterns(
  sessions: { date: string; wasSkipped: boolean; skipReason: string | null }[]
): SkipPattern {
  const reasonCounts = new Map<string, number>();
  const weekdayTotals = new Map<number, { skipped: number; planned: number }>();

  for (const session of sessions) {
    if (session.wasSkipped && session.skipReason) {
      reasonCounts.set(session.skipReason, (reasonCounts.get(session.skipReason) ?? 0) + 1);
    }
    // getDay(): 0=Sunday. Shift so 1=Monday..7=Sunday to match the rest of the app.
    const jsDay = parseISO(session.date).getDay();
    const weekday = jsDay === 0 ? 7 : jsDay;
    const entry = weekdayTotals.get(weekday) ?? { skipped: 0, planned: 0 };
    entry.planned++;
    if (session.wasSkipped) entry.skipped++;
    weekdayTotals.set(weekday, entry);
  }

  const byWeekday = [...weekdayTotals.entries()]
    .map(([weekday, v]) => ({ ...v, weekday, ratio: v.planned > 0 ? v.skipped / v.planned : 0 }))
    .sort((a, b) => a.weekday - b.weekday);

  // Only call out a weekday once there's enough of it to be a pattern rather than a bad week.
  const candidates = byWeekday.filter((d) => d.planned >= MIN_SESSIONS_FOR_PATTERN && d.skipped > 0);
  const worst = candidates.sort((a, b) => b.ratio - a.ratio)[0];

  return {
    byReason: [...reasonCounts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
    byWeekday,
    worstWeekday: worst ? { weekday: worst.weekday, ratio: worst.ratio, skipped: worst.skipped, planned: worst.planned } : null,
  };
}

// ============================================================
// Running intensity distribution (§7.7)
// ============================================================

export interface ZoneDistribution {
  totalSeconds: number;
  hardSeconds: number;
  hardShare: number;
  tooMuchHard: boolean;
}

const HARD_ZONE_THRESHOLD = 0.7; // Z3 starts at 70% of HR reserve
const MAX_HARD_SHARE = 0.25;

/**
 * Share of running time spent at Z3 or above. Running the easy days too hard is the single
 * most common way to wreck a lifting programme with cardio, so this is a flag in its own right.
 * Runs without HR data are counted in the total but never as hard — they'd otherwise inflate it.
 */
export function zoneDistribution(
  runs: { durationS: number; avgHr: number | null }[],
  hrMax: number,
  hrRest: number
): ZoneDistribution {
  const hardThresholdBpm = (hrMax - hrRest) * HARD_ZONE_THRESHOLD + hrRest;
  let totalSeconds = 0;
  let hardSeconds = 0;

  for (const run of runs) {
    totalSeconds += run.durationS;
    if (run.avgHr !== null && run.avgHr >= hardThresholdBpm) hardSeconds += run.durationS;
  }

  const hardShare = totalSeconds > 0 ? hardSeconds / totalSeconds : 0;
  return { totalSeconds, hardSeconds, hardShare, tooMuchHard: hardShare > MAX_HARD_SHARE };
}

// ============================================================
// Weekly volume progression guardrails (§7.7)
// ============================================================

export const MAX_WEEKLY_KM_INCREASE = 0.1;
export const DOWN_WEEK_EVERY = 4;
export const DOWN_WEEK_FACTOR = 0.7;

export interface WeeklyKmPlan {
  suggestedKm: number;
  isDownWeek: boolean;
  reason: string;
}

/** Enforces the 10% rule, with every fourth week pulled back to ~70%. */
export function nextWeekKm(previousWeekKm: number, weekIndex: number): WeeklyKmPlan {
  const isDownWeek = weekIndex > 0 && weekIndex % DOWN_WEEK_EVERY === 0;
  if (isDownWeek) {
    return {
      suggestedKm: previousWeekKm * DOWN_WEEK_FACTOR,
      isDownWeek: true,
      reason: "Every fourth week is a down week — about 70% of last week.",
    };
  }
  return {
    suggestedKm: previousWeekKm * (1 + MAX_WEEKLY_KM_INCREASE),
    isDownWeek: false,
    reason: "Up to 10% more than last week.",
  };
}

// ============================================================
// Adherence component inputs, derived from what's actually logged
// ============================================================

export interface AdherenceCounts {
  daysOnKcal: number;
  daysWithTarget: number;
  daysProteinHit: number;
  sessionsDone: number;
  sessionsPlanned: number;
  runsDone: number;
  runsPlanned: number;
  weighInsLogged: number;
  weighInsExpected: number;
  habitsDone: number;
  habitsPossible: number;
}

export function adherenceInputsFrom(counts: AdherenceCounts) {
  const ratio = (done: number, total: number) => (total <= 0 ? 1 : Math.max(0, Math.min(1, done / total)));
  return {
    kcalWithinTargetRatio: ratio(counts.daysOnKcal, counts.daysWithTarget),
    proteinHitRatio: ratio(counts.daysProteinHit, counts.daysWithTarget),
    sessionsDone: counts.sessionsDone,
    sessionsPlanned: counts.sessionsPlanned,
    runsDone: counts.runsDone,
    runsPlanned: counts.runsPlanned,
    weighInsLogged: counts.weighInsLogged,
    weighInsExpected: counts.weighInsExpected,
    habitsCompletionRatio: ratio(counts.habitsDone, counts.habitsPossible),
  };
}

// ============================================================
// e1RM change on the main lifts across the review week
// ============================================================

export interface LiftChange {
  exerciseName: string;
  startE1rm: number;
  endE1rm: number;
  deltaPct: number;
}

export function liftChanges(
  series: { exerciseName: string; points: { date: string; e1rm: number }[] }[]
): LiftChange[] {
  return series
    .map(({ exerciseName, points }) => {
      const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
      if (sorted.length < 2) return null;
      const start = sorted[0].e1rm;
      const end = sorted[sorted.length - 1].e1rm;
      if (start <= 0) return null;
      return { exerciseName, startE1rm: start, endE1rm: end, deltaPct: ((end - start) / start) * 100 };
    })
    .filter((c): c is LiftChange => c !== null)
    .sort((a, b) => a.deltaPct - b.deltaPct); // worst first — that's the signal worth seeing
}
