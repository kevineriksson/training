import { addDays, format, parseISO, startOfWeek, subDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import {
  acwr,
  adaptiveTdee,
  adherenceScore,
  classifyAcwr,
  classifyAdherence,
  classifyRateOfLoss,
  computeTrendWeight,
  fatigueFlag,
  hrMax,
  recommendAdjustment,
  targetWeeklyLossKgRange,
  tdeeStatic,
  bmrKatchMcArdle,
  bmrMifflinMale,
  leanMassKg,
  type AdherenceBand,
} from "@/lib/formulas";
import { isKcalOnTarget, isProteinHit, resolveTargetForDate, cycledTarget } from "@/lib/nutrition";
import { diaryForDate, dayTypeFor, PROFILE } from "@/lib/nutrition-day";
import { programWeekShape } from "@/lib/session-day";
import { isTrainingSession, plannedSessionsForWeek } from "@/lib/training-days";
import {
  adherenceInputsFrom,
  dayStreak,
  liftChanges,
  nextWeekKm,
  skipPatterns,
  zoneDistribution,
  type LiftChange,
  type SkipPattern,
} from "@/lib/review-math";

export const HR_REST_BPM = 60; // no wearable integration yet; a reasonable default for the profile
const ADAPTIVE_TDEE_WINDOW_DAYS = 14;
const MAIN_LIFT_PATTERNS = [/incline press/i, /squat/i, /rdl/i, /leg press/i, /lat pulldown/i, /row/i];

export function weekStartFor(date: string): string {
  return format(startOfWeek(parseISO(date), { weekStartsOn: 1 }), "yyyy-MM-dd");
}

export function weekDates(weekStartDate: string): string[] {
  return Array.from({ length: 7 }, (_, i) => format(addDays(parseISO(weekStartDate), i), "yyyy-MM-dd"));
}

export interface ReviewData {
  weekStartDate: string;
  dates: string[];
  saved: { wins: string | null; friction: string | null; notes: string | null; adjustmentApplied: boolean } | null;

  trend: { startKg: number | null; endKg: number | null; deltaKg: number | null; weeklyPctChange: number | null };
  nutrition: {
    daysLogged: number;
    avgKcal: number | null;
    avgProteinG: number | null;
    daysOnKcal: number;
    daysProteinHit: number;
    daysWithTarget: number;
  };
  energy: {
    staticTdee: number;
    adaptiveTdee: number | null;
    diverged: boolean;
    divergenceKcal: number | null;
    /** Days left out of the adaptive window because they contained a guessed entry. */
    estimateDaysExcluded: number;
  };
  training: {
    sessionsDone: number;
    sessionsPlanned: number;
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
  weighIns: { logged: number; expected: number; streak: { current: number; longest: number } };
  diaryStreak: { current: number; longest: number };
  skips: SkipPattern;
  adherence: { score: number; band: AdherenceBand };
  recommendation: {
    action: string;
    deltaKcal: number;
    message: string;
    currentKcal: number | null;
    proposedKcal: number | null;
  } | null;
}

async function bodyweightAndBmr() {
  const latest = await prisma.weighIn.findFirst({ orderBy: { date: "desc" } });
  const weightKg = latest?.weightKg ?? PROFILE.fallbackWeightKg;
  const bodyFatPct = latest?.bodyFatPct ?? PROFILE.bodyFatPct;
  const bmr = bodyFatPct
    ? bmrKatchMcArdle(leanMassKg(weightKg, bodyFatPct))
    : bmrMifflinMale(weightKg, PROFILE.heightCm, PROFILE.age);
  return { weightKg, bmr };
}

export async function buildReview(weekStartDate: string): Promise<ReviewData> {
  const dates = weekDates(weekStartDate);
  const weekEnd = dates[dates.length - 1];
  const { bmr } = await bodyweightAndBmr();

  const [allWeighIns, targetPeriods, saved] = await Promise.all([
    prisma.weighIn.findMany({ orderBy: { date: "asc" } }),
    prisma.targetPeriod.findMany({ orderBy: { effectiveFrom: "asc" } }),
    prisma.weeklyReview.findUnique({ where: { weekStartDate } }),
  ]);

  // ---- Trend weight across the week (trend, never raw — §7.2) ----
  const trendSeries = computeTrendWeight(allWeighIns.map((w) => ({ date: w.date, weightKg: w.weightKg })));
  const inWeek = trendSeries.filter((p) => p.date >= weekStartDate && p.date <= weekEnd);
  const before = trendSeries.filter((p) => p.date < weekStartDate);
  const startKg = before.length > 0 ? before[before.length - 1].trendKg : (inWeek[0]?.trendKg ?? null);
  const endKg = inWeek.length > 0 ? inWeek[inWeek.length - 1].trendKg : null;
  const deltaKg = startKg !== null && endKg !== null ? endKg - startKg : null;
  const weeklyPctChange = deltaKg !== null && startKg ? (deltaKg / startKg) * 100 : null;

  // ---- Nutrition ----
  let kcalTotal = 0;
  let proteinTotal = 0;
  let daysLogged = 0;
  let daysOnKcal = 0;
  let daysProteinHit = 0;
  let daysWithTarget = 0;

  for (const date of dates) {
    const [diary, dayType] = await Promise.all([diaryForDate(date), dayTypeFor(date)]);
    if (diary.entries.length === 0) continue;
    daysLogged++;
    kcalTotal += diary.totals.kcal;
    proteinTotal += diary.totals.proteinG;

    const flat = resolveTargetForDate(date, targetPeriods);
    if (!flat) continue;
    // Each day scores against its own target type — a rest day at the flat number is an overshoot.
    const dayTarget = cycledTarget(flat, dayType);
    daysWithTarget++;
    if (isKcalOnTarget(diary.totals.kcal, dayTarget.kcal)) daysOnKcal++;
    if (isProteinHit(diary.totals.proteinG, dayTarget.proteinG)) daysProteinHit++;
  }

  const avgKcal = daysLogged > 0 ? kcalTotal / daysLogged : null;
  const avgProteinG = daysLogged > 0 ? proteinTotal / daysLogged : null;

  // ---- Adaptive TDEE: real intake plus real trend movement beats the calculator from day 14 ----
  const windowStart = format(subDays(parseISO(weekEnd), ADAPTIVE_TDEE_WINDOW_DAYS - 1), "yyyy-MM-dd");
  const windowDates = Array.from({ length: ADAPTIVE_TDEE_WINDOW_DAYS }, (_, i) =>
    format(addDays(parseISO(windowStart), i), "yyyy-MM-dd")
  );
  let windowKcal = 0;
  let windowDaysLogged = 0;
  let windowDaysExcluded = 0;
  for (const date of windowDates) {
    const diary = await diaryForDate(date);
    if (diary.entries.length === 0) continue;
    // A day containing a guessed entry has an unknown total, so averaging it in would quietly
    // corrupt the one number the app actually trusts (§10.9).
    if (diary.hasEstimate) {
      windowDaysExcluded++;
      continue;
    }
    windowDaysLogged++;
    windowKcal += diary.totals.kcal;
  }

  const windowTrend = trendSeries.filter((p) => p.date >= windowStart && p.date <= weekEnd);
  const windowTrendDelta =
    windowTrend.length >= 2 ? windowTrend[windowTrend.length - 1].trendKg - windowTrend[0].trendKg : null;

  const staticTdee = tdeeStatic(bmr, PROFILE.activityMultiplier);
  // Needs most of the window logged to mean anything; a couple of days would just be noise.
  const hasEnoughData = windowDaysLogged >= ADAPTIVE_TDEE_WINDOW_DAYS - 4 && windowTrendDelta !== null;
  const adaptive = hasEnoughData
    ? adaptiveTdee(windowKcal / windowDaysLogged, windowTrendDelta!, ADAPTIVE_TDEE_WINDOW_DAYS)
    : null;
  const divergenceKcal = adaptive !== null ? adaptive - staticTdee : null;

  // ---- Training ----
  const sessions = await prisma.workoutSession.findMany({
    where: { date: { gte: weekStartDate, lte: weekEnd } },
    include: { setLogs: { include: { exercise: true } } },
  });
  // Real training only: finished, or with working sets logged. A session opened and abandoned
  // without a set isn't a workout done.
  const sessionsDone = sessions.filter((s) =>
    isTrainingSession({ wasSkipped: s.wasSkipped, endedAt: s.endedAt, workingSets: s.setLogs.filter((l) => !l.isWarmup).length })
  ).length;
  const skippedCount = sessions.filter((s) => s.wasSkipped).length;
  const hardSets = sessions.reduce((sum, s) => sum + s.setLogs.filter((l) => !l.isWarmup).length, 0);

  const program = await prisma.program.findFirst({ orderBy: { importedAt: "desc" } });
  // The program advances on completed workouts, so which weekdays you lift is up to you — what
  // it asks for is a number of sessions a week. Weeks before it starts or after it's finished
  // ask for none, and scoring those out of five would be nonsense.
  const shape = await programWeekShape();
  const sessionsPlanned = shape ? plannedSessionsForWeek(dates, shape) : 0;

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

  // ---- Weigh-ins, streaks, skips ----
  const weekWeighIns = allWeighIns.filter((w) => w.date >= weekStartDate && w.date <= weekEnd);
  const diaryDates = await prisma.diaryEntry.findMany({
    select: { date: true },
    distinct: ["date"],
    orderBy: { date: "asc" },
  });
  const today = format(new Date(), "yyyy-MM-dd");

  const allSessions = await prisma.workoutSession.findMany({
    select: { date: true, wasSkipped: true, skipReason: true },
  });

  // ---- Adherence ----
  const habitLogs = await prisma.habitLog.findMany({ where: { date: { gte: weekStartDate, lte: weekEnd } } });
  const habitCount = await prisma.habit.count();
  const inputs = adherenceInputsFrom({
    daysOnKcal,
    daysWithTarget,
    daysProteinHit,
    sessionsDone,
    sessionsPlanned,
    runsDone: doneRuns.length,
    runsPlanned: 3, // §8 plan: three easy runs a week alongside the lifting split
    weighInsLogged: weekWeighIns.length,
    weighInsExpected: 7,
    habitsDone: habitLogs.filter((h) => h.done).length,
    habitsPossible: habitCount * 7,
  });
  const score = adherenceScore(inputs);

  // ---- Recommendation (§7.4) ----
  const currentTarget = resolveTargetForDate(weekEnd, targetPeriods);
  let recommendation: ReviewData["recommendation"] = null;
  if (currentTarget && weeklyPctChange !== null) {
    const rateClass = classifyRateOfLoss(weeklyPctChange);
    // Count how many consecutive prior weeks were also too slow, so "two weeks running" is real.
    let consecutiveTooSlow = rateClass === "too_slow" ? 1 : 0;
    if (rateClass === "too_slow") {
      for (let w = 1; w <= 3; w++) {
        const prevStart = format(subDays(parseISO(weekStartDate), w * 7), "yyyy-MM-dd");
        const prevEnd = format(addDays(parseISO(prevStart), 6), "yyyy-MM-dd");
        const prevIn = trendSeries.filter((p) => p.date >= prevStart && p.date <= prevEnd);
        const prevBefore = trendSeries.filter((p) => p.date < prevStart);
        if (prevIn.length === 0 || prevBefore.length === 0) break;
        const prevStartKg = prevBefore[prevBefore.length - 1].trendKg;
        const prevDelta = prevIn[prevIn.length - 1].trendKg - prevStartKg;
        const prevPct = prevStartKg ? (prevDelta / prevStartKg) * 100 : 0;
        if (classifyRateOfLoss(prevPct) === "too_slow") consecutiveTooSlow++;
        else break;
      }
    }

    const waistMeasurements = await prisma.measurement.findMany({
      where: { site: "waistNavel", date: { lte: weekEnd } },
      orderBy: { date: "desc" },
      take: 2,
    });
    const waistTrendDown =
      waistMeasurements.length === 2 ? waistMeasurements[0].valueCm < waistMeasurements[1].valueCm : false;

    const result = recommendAdjustment({
      rateClass,
      consecutiveTooSlowWeeks: consecutiveTooSlow,
      stepsAlreadyIncreased: false,
      waistTrendDown,
      currentKcal: currentTarget.kcal,
      bmr,
    });
    recommendation = {
      action: result.action,
      deltaKcal: result.deltaKcal,
      message: result.message,
      currentKcal: currentTarget.kcal,
      proposedKcal: currentTarget.kcal + result.deltaKcal,
    };
  }

  return {
    weekStartDate,
    dates,
    saved: saved
      ? { wins: saved.wins, friction: saved.friction, notes: saved.notes, adjustmentApplied: saved.adjustmentApplied }
      : null,
    trend: { startKg, endKg, deltaKg, weeklyPctChange },
    nutrition: { daysLogged, avgKcal, avgProteinG, daysOnKcal, daysProteinHit, daysWithTarget },
    energy: {
      staticTdee,
      adaptiveTdee: adaptive,
      diverged: divergenceKcal !== null && Math.abs(divergenceKcal) > 300,
      divergenceKcal,
      estimateDaysExcluded: windowDaysExcluded,
    },
    training: { sessionsDone, sessionsPlanned, hardSets, skipped: skippedCount, lifts, fatigueFlagged },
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
    weighIns: {
      logged: weekWeighIns.length,
      expected: 7,
      streak: dayStreak(allWeighIns.map((w) => w.date), today),
    },
    diaryStreak: dayStreak(diaryDates.map((d) => d.date), today),
    skips: skipPatterns(allSessions),
    adherence: { score, band: classifyAdherence(score) },
    recommendation,
  };
}

export function targetLossBand(weightKg: number) {
  return targetWeeklyLossKgRange(weightKg);
}

export async function currentBodyweight() {
  const { weightKg } = await bodyweightAndBmr();
  return weightKg;
}
