import { addDays, format, parseISO, subDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import {
  acwr,
  classifyAcwr,
  computeTrendWeight,
  fatigueFlag,
  hrMax,
  targetWeeklyLossKgRange,
} from "@/lib/formulas";
import {
  consistencyScore,
  datesOfWeek,
  mondayOf,
  recentTrainingWeeks,
  weekStreak,
  type TrainingWeek,
} from "@/lib/consistency";
import { PROFILE } from "@/lib/profile";
import { programWeekShape } from "@/lib/session-day";
import { trainingSessionDates } from "@/lib/training-log";
import { liftChanges, nextWeekKm, skipPatterns, zoneDistribution, type LiftChange, type SkipPattern } from "@/lib/review-math";

export const HR_REST_BPM = 60; // no wearable integration yet; a reasonable default for the profile
const RECENT_WEEKS = 8;
// Far enough back that "longest" covers a full training block and then some.
const STREAK_WEEKS = 52;
const MAIN_LIFT_PATTERNS = [/incline press/i, /squat/i, /rdl/i, /leg press/i, /lat pulldown/i, /row/i];

export function weekStartFor(date: string): string {
  return mondayOf(date);
}

export interface ReviewData {
  weekStartDate: string;
  dates: string[];
  saved: { wins: string | null; friction: string | null; notes: string | null } | null;

  trend: { startKg: number | null; endKg: number | null; deltaKg: number | null; weeklyPctChange: number | null };
  /** The headline: planned sessions done, this week and over the weeks before it. */
  consistency: {
    week: TrainingWeek;
    score: number | null;
    recentWeeks: TrainingWeek[];
    streak: { current: number; longest: number };
  };
  training: {
    hardSets: number;
    skipped: number;
    lifts: LiftChange[];
    fatigueFlagged: { exerciseName: string; deltaPct: number }[];
  };
  running: {
    runsDone: number;
    runsPlanned: number;
    km: number;
    acwr: number | null;
    acwrBand: "green" | "amber" | "red" | null;
    hardShare: number;
    tooMuchHard: boolean;
    nextWeek: { suggestedKm: number; isDownWeek: boolean; reason: string };
  };
  weighIns: { logged: number; expected: number };
  skips: SkipPattern;
}

export async function buildReview(weekStartDate: string): Promise<ReviewData> {
  const dates = datesOfWeek(weekStartDate);
  const weekEnd = dates[dates.length - 1];
  const today = format(new Date(), "yyyy-MM-dd");

  const [allWeighIns, saved, trainingDates, shape] = await Promise.all([
    prisma.weighIn.findMany({ orderBy: { date: "asc" } }),
    prisma.weeklyReview.findUnique({ where: { weekStartDate } }),
    trainingSessionDates(),
    programWeekShape(),
  ]);

  // ---- Training consistency ----
  const weeks = recentTrainingWeeks(weekStartDate, STREAK_WEEKS, trainingDates, shape, today);
  const week = weeks[weeks.length - 1];

  // ---- Trend weight across the week (trend, never raw — §7.2) ----
  const trendSeries = computeTrendWeight(allWeighIns.map((w) => ({ date: w.date, weightKg: w.weightKg })));
  const inWeek = trendSeries.filter((p) => p.date >= weekStartDate && p.date <= weekEnd);
  const before = trendSeries.filter((p) => p.date < weekStartDate);
  const startKg = before.length > 0 ? before[before.length - 1].trendKg : (inWeek[0]?.trendKg ?? null);
  const endKg = inWeek.length > 0 ? inWeek[inWeek.length - 1].trendKg : null;
  const deltaKg = startKg !== null && endKg !== null ? endKg - startKg : null;
  const weeklyPctChange = deltaKg !== null && startKg ? (deltaKg / startKg) * 100 : null;

  // ---- Training ----
  const sessions = await prisma.workoutSession.findMany({
    where: { date: { gte: weekStartDate, lte: weekEnd } },
    include: { setLogs: { include: { exercise: true } } },
  });
  const skippedCount = sessions.filter((s) => s.wasSkipped).length;
  const hardSets = sessions.reduce((sum, s) => sum + s.setLogs.filter((l) => !l.isWarmup).length, 0);

  const program = await prisma.program.findFirst({ orderBy: { importedAt: "desc" } });

  const seriesByExercise = new Map<string, { date: string; e1rm: number }[]>();
  for (const session of sessions) {
    for (const log of session.setLogs) {
      if (log.isWarmup || !log.e1rm) continue;
      if (!MAIN_LIFT_PATTERNS.some((p) => p.test(log.exercise.name))) continue;
      const existing = seriesByExercise.get(log.exercise.name) ?? [];
      existing.push({ date: session.date, e1rm: log.e1rm });
      seriesByExercise.set(log.exercise.name, existing);
    }
  }
  const lifts = liftChanges(
    [...seriesByExercise.entries()].map(([exerciseName, points]) => ({ exerciseName, points }))
  );

  // ---- Fatigue flag: three weeks of e1RM against a falling trend weight (§7.6) ----
  const fatigueFlagged: { exerciseName: string; deltaPct: number }[] = [];
  if (deltaKg !== null && deltaKg < 0) {
    for (const [exerciseName] of seriesByExercise) {
      const weeklyMax: number[] = [];
      for (let w = 2; w >= 0; w--) {
        const start = format(subDays(parseISO(weekStartDate), w * 7), "yyyy-MM-dd");
        const end = format(addDays(parseISO(start), 6), "yyyy-MM-dd");
        const logs = await prisma.setLog.findMany({
          where: {
            isWarmup: false,
            exercise: { name: exerciseName },
            session: { date: { gte: start, lte: end } },
          },
          select: { e1rm: true },
        });
        const values = logs.map((l) => l.e1rm ?? 0).filter((v) => v > 0);
        if (values.length === 0) break;
        weeklyMax.push(Math.max(...values));
      }
      if (weeklyMax.length === 3) {
        const [w0, w1, w2] = weeklyMax;
        if (fatigueFlag([w0, w1, w2], deltaKg)) {
          fatigueFlagged.push({ exerciseName, deltaPct: ((w2 - w0) / w0) * 100 });
        }
      }
    }
  }

  // ---- Running ----
  const weekRuns = await prisma.run.findMany({ where: { date: { gte: weekStartDate, lte: weekEnd } } });
  const doneRuns = weekRuns.filter((r) => !r.wasSkipped);
  const km = doneRuns.reduce((sum, r) => sum + r.distanceM, 0) / 1000;

  const priorWeeksKm: number[] = [];
  for (let w = 1; w <= 4; w++) {
    const start = format(subDays(parseISO(weekStartDate), w * 7), "yyyy-MM-dd");
    const end = format(addDays(parseISO(start), 6), "yyyy-MM-dd");
    const runs = await prisma.run.findMany({ where: { date: { gte: start, lte: end }, wasSkipped: false } });
    priorWeeksKm.push(runs.reduce((sum, r) => sum + r.distanceM, 0) / 1000);
  }
  const acwrValue = acwr(km, priorWeeksKm);
  const zones = zoneDistribution(
    doneRuns.map((r) => ({ durationS: r.durationS, avgHr: r.avgHr })),
    hrMax(PROFILE.age),
    HR_REST_BPM
  );
  const weeksSinceStart = program
    ? Math.max(0, Math.floor((parseISO(weekStartDate).getTime() - parseISO(program.startDate).getTime()) / (7 * 86400000)))
    : 0;

  // ---- Weigh-ins, skips ----
  const weekWeighIns = allWeighIns.filter((w) => w.date >= weekStartDate && w.date <= weekEnd);

  const allSessions = await prisma.workoutSession.findMany({
    select: { date: true, wasSkipped: true, skipReason: true },
  });

  return {
    weekStartDate,
    dates,
    saved: saved ? { wins: saved.wins, friction: saved.friction, notes: saved.notes } : null,
    trend: { startKg, endKg, deltaKg, weeklyPctChange },
    consistency: {
      week,
      score: consistencyScore(week),
      recentWeeks: weeks.slice(-RECENT_WEEKS),
      streak: weekStreak(weeks),
    },
    training: { hardSets, skipped: skippedCount, lifts, fatigueFlagged },
    running: {
      runsDone: doneRuns.length,
      runsPlanned: 3,
      km,
      acwr: acwrValue,
      acwrBand: acwrValue !== null ? classifyAcwr(acwrValue) : null,
      hardShare: zones.hardShare,
      tooMuchHard: zones.tooMuchHard,
      nextWeek: nextWeekKm(km, weeksSinceStart),
    },
    weighIns: { logged: weekWeighIns.length, expected: 7 },
    skips: skipPatterns(allSessions),
  };
}

export function targetLossBand(weightKg: number) {
  return targetWeeklyLossKgRange(weightKg);
}

export async function currentBodyweight() {
  const latest = await prisma.weighIn.findFirst({ orderBy: { date: "desc" } });
  return latest?.weightKg ?? PROFILE.fallbackWeightKg;
}
