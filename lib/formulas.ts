import { differenceInCalendarDays } from "date-fns";

// ============================================================
// §7.1 Energy
// ============================================================

export function leanMassKg(weightKg: number, bodyFatPct: number): number {
  return weightKg * (1 - bodyFatPct / 100);
}

export function bmrMifflinMale(weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
}

export function bmrKatchMcArdle(leanMassKgValue: number): number {
  return 370 + 21.6 * leanMassKgValue;
}

export function tdeeStatic(bmr: number, activityMultiplier: number): number {
  return bmr * activityMultiplier;
}

/**
 * From day 14: adaptive TDEE trusts real intake + observed weight trend over the static estimate.
 */
export function adaptiveTdee(meanDailyKcalLast14d: number, trendWeightDeltaKg: number, days: number): number {
  return meanDailyKcalLast14d + (trendWeightDeltaKg * 7700) / days;
}

export function tdeeDivergence(adaptive: number, staticEstimate: number): { deltaKcal: number; diverged: boolean } {
  const deltaKcal = adaptive - staticEstimate;
  return { deltaKcal, diverged: Math.abs(deltaKcal) > 300 };
}

// ============================================================
// §7.2 Trend weight — 20% EMA over successive weigh-ins
// ============================================================

export interface WeighInPoint {
  date: string; // ISO
  weightKg: number;
}

export interface TrendPoint extends WeighInPoint {
  trendKg: number;
  gapDaysSincePrevious: number | null;
  breaksLine: boolean; // gap > 3 days since the previous logged entry
}

const TREND_EMA_ALPHA = 0.2;
const TREND_GAP_BREAK_DAYS = 3;

/**
 * Entries must be pre-sorted ascending by date. Duplicate/unsorted input is a caller error, not handled here.
 */
export function computeTrendWeight(entries: WeighInPoint[]): TrendPoint[] {
  const points: TrendPoint[] = [];
  let trend = 0;
  entries.forEach((entry, i) => {
    if (i === 0) {
      trend = entry.weightKg;
      points.push({ ...entry, trendKg: trend, gapDaysSincePrevious: null, breaksLine: false });
      return;
    }
    trend = trend + TREND_EMA_ALPHA * (entry.weightKg - trend);
    const gapDays = differenceInCalendarDays(new Date(entry.date), new Date(entries[i - 1].date));
    points.push({
      ...entry,
      trendKg: trend,
      gapDaysSincePrevious: gapDays,
      breaksLine: gapDays > TREND_GAP_BREAK_DAYS,
    });
  });
  return points;
}

// ============================================================
// §7.3 Macros
// ============================================================

export function targetKcal(adaptiveTdeeValue: number, deficitPct = 0.17): number {
  return adaptiveTdeeValue * (1 - deficitPct);
}

export function proteinG(weightKg: number, multiplier = 2.2, floorMultiplier = 1.8): number {
  return Math.max(weightKg * multiplier, weightKg * floorMultiplier);
}

export function fatG(weightKg: number, multiplier = 1.0, floorMultiplier = 0.6): number {
  return Math.max(weightKg * multiplier, weightKg * floorMultiplier);
}

export function carbsG(kcal: number, proteinGValue: number, fatGValue: number): number {
  return Math.max(0, (kcal - 4 * proteinGValue - 9 * fatGValue) / 4);
}

export interface CalorieCyclingResult {
  trainingDayKcal: number;
  restDayKcal: number;
}

/**
 * Same weekly total, shifted toward training days. `trainingBoostPct` is the fraction training
 * days run above the flat target; the rest-day figure is derived so the weekly total is unchanged.
 */
export function calorieCycling(
  flatTargetKcal: number,
  trainingDaysPerWeek: number,
  restDaysPerWeek: number,
  trainingBoostPct = 0.05
): CalorieCyclingResult {
  const totalDays = trainingDaysPerWeek + restDaysPerWeek;
  const trainingDayKcal = flatTargetKcal * (1 + trainingBoostPct);
  const restDayKcal =
    restDaysPerWeek === 0 ? trainingDayKcal : (flatTargetKcal * totalDays - trainingDayKcal * trainingDaysPerWeek) / restDaysPerWeek;
  return { trainingDayKcal, restDayKcal };
}

// ============================================================
// §7.4 Rate-of-loss guardrails
// ============================================================

export function targetWeeklyLossKgRange(weightKg: number): { low: number; high: number } {
  return { low: 0.005 * weightKg, high: 0.0075 * weightKg };
}

export type RateOfLossClass = "too_fast" | "in_band" | "too_slow";

/** weeklyPctChange: negative = loss, e.g. -0.5 means lost 0.5% of bodyweight this week. */
export function classifyRateOfLoss(weeklyPctChange: number): RateOfLossClass {
  const magnitude = Math.abs(weeklyPctChange);
  if (magnitude > 0.75) return "too_fast";
  if (magnitude < 0.25) return "too_slow";
  return "in_band";
}

export interface AdjustmentInput {
  rateClass: RateOfLossClass;
  consecutiveTooSlowWeeks: number;
  stepsAlreadyIncreased: boolean;
  waistTrendDown: boolean;
  currentKcal: number;
  bmr: number;
}

export interface AdjustmentResult {
  action: "add_carbs" | "hold" | "add_steps" | "subtract_kcal" | "hold_recomposition";
  deltaKcal: number;
  message: string;
}

const KCAL_FLOOR_MULTIPLIER = 1.1;

export function applyKcalFloor(candidateKcal: number, bmr: number): number {
  return Math.max(candidateKcal, bmr * KCAL_FLOOR_MULTIPLIER);
}

export function recommendAdjustment(input: AdjustmentInput): AdjustmentResult {
  if (input.rateClass === "too_fast") {
    return {
      action: "add_carbs",
      deltaKcal: applyKcalFloor(input.currentKcal + 150, input.bmr) - input.currentKcal,
      message: "Losing faster than the band allows — adding 150 kcal of carbs to protect performance on a near-failure program.",
    };
  }
  if (input.rateClass === "in_band") {
    if (input.waistTrendDown && input.consecutiveTooSlowWeeks === 0) {
      return { action: "hold", deltaKcal: 0, message: "On track — hold current targets." };
    }
    return { action: "hold", deltaKcal: 0, message: "On track — hold current targets." };
  }
  // too_slow
  if (input.rateClass === "too_slow" && input.consecutiveTooSlowWeeks >= 2 && input.waistTrendDown) {
    return {
      action: "hold_recomposition",
      deltaKcal: 0,
      message: "Scale is flat but waist is down — recomposition is happening. Hold.",
    };
  }
  if (input.rateClass === "too_slow" && input.consecutiveTooSlowWeeks >= 2) {
    if (!input.stepsAlreadyIncreased) {
      return { action: "add_steps", deltaKcal: 0, message: "Too slow for two weeks — add 2000 steps/day before cutting food." };
    }
    const newKcal = applyKcalFloor(input.currentKcal - 150, input.bmr);
    return { action: "subtract_kcal", deltaKcal: newKcal - input.currentKcal, message: "Steps already increased — subtracting 150 kcal." };
  }
  return { action: "hold", deltaKcal: 0, message: "Hold — insufficient consecutive weeks to act." };
}

// ============================================================
// §7.5 Body composition
// ============================================================

export function navyBodyFatPctMale(waistCm: number, neckCm: number, heightCm: number): number {
  return 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450;
}

export function ffmi(leanMassKgValue: number, heightM: number): number {
  return leanMassKgValue / (heightM * heightM);
}

export function normalizedFfmi(ffmiValue: number, heightM: number): number {
  return ffmiValue + 6.1 * (1.8 - heightM);
}

// ============================================================
// §7.6 Strength progression
// ============================================================

export function epley1RM(weightKg: number, reps: number): number {
  return weightKg * (1 + reps / 30);
}

export interface LoggedSet {
  weightKg: number;
  reps: number;
  actualRir: number;
}

export interface ProgressionTargets {
  repLow: number;
  repHigh: number;
  rirTargets: number[]; // one per set, matches lastSessionSets order
}

export type ProgressionAction = "increase_load" | "add_rep" | "decrease_load" | "hold";

export interface ProgressionSuggestion {
  action: ProgressionAction;
  loadMultiplier?: number; // for increase_load / decrease_load
  resetToRepLow?: boolean;
}

/**
 * Min-Max is autoregulated by RIR, not double progression — this only surfaces "beat last week"
 * on screen. The prescribed RIR remains the real governor; nothing here is auto-applied.
 */
export function suggestNextTarget(
  lastSessionSets: LoggedSet[],
  targets: ProgressionTargets,
  isUpperBody: boolean,
  missedRepLowTwiceRunning: boolean
): ProgressionSuggestion {
  if (missedRepLowTwiceRunning) {
    return { action: "decrease_load", loadMultiplier: 0.9 };
  }
  const hitTop = lastSessionSets.every(
    (s, i) => s.reps >= targets.repHigh && s.actualRir <= (targets.rirTargets[i] ?? targets.rirTargets[0])
  );
  if (hitTop) {
    return { action: "increase_load", loadMultiplier: isUpperBody ? 1 + 2.5 / 100 : 1 + 5 / 100, resetToRepLow: true };
  }
  const withinRange = lastSessionSets.every((s) => s.reps >= targets.repLow && s.reps <= targets.repHigh);
  if (withinRange) {
    return { action: "add_rep" };
  }
  return { action: "hold" };
}

/** Flags the earliest honest signal that deficit/sleep/running load is too much for this lift. */
export function fatigueFlag(lastThreeWeeksE1rm: [number, number, number], weightTrendDeltaKg: number): boolean {
  const [w0, w1, w2] = lastThreeWeeksE1rm;
  const totalDropPct = ((w2 - w0) / w0) * 100;
  const week1Drop = w1 < w0;
  const week2Drop = w2 < w1;
  return week1Drop && week2Drop && totalDropPct < -5 && weightTrendDeltaKg < 0;
}

// ============================================================
// §7.7 Running
// ============================================================

export function paceSecPerKm(durationS: number, distanceM: number): number {
  return durationS / (distanceM / 1000);
}

export function estKcalRunning(weightKg: number, distanceM: number): number {
  return 1.036 * weightKg * (distanceM / 1000);
}

export function hrMax(age: number): number {
  return 208 - 0.7 * age;
}

export function karvonenTargetHr(hrMaxValue: number, hrRest: number, intensityFraction: number): number {
  return (hrMaxValue - hrRest) * intensityFraction + hrRest;
}

export interface HrZoneBounds {
  z1: [number, number];
  z2: [number, number];
  z3: [number, number];
  z4: [number, number];
  z5: [number, number];
}

export function hrZoneBounds(hrMaxValue: number, hrRest: number): HrZoneBounds {
  const at = (pct: number) => karvonenTargetHr(hrMaxValue, hrRest, pct);
  return {
    z1: [at(0.5), at(0.6)],
    z2: [at(0.6), at(0.7)],
    z3: [at(0.7), at(0.8)],
    z4: [at(0.8), at(0.9)],
    z5: [at(0.9), at(1.0)],
  };
}

export type AcwrBand = "green" | "amber" | "red";

export function acwr(thisWeekKm: number, previousFourWeeksKm: number[]): number | null {
  const validHistory = previousFourWeeksKm.filter((km) => km > 0);
  if (validHistory.length === 0) return null;
  const mean = previousFourWeeksKm.reduce((a, b) => a + b, 0) / previousFourWeeksKm.length;
  if (mean === 0) return null;
  return thisWeekKm / mean;
}

export function classifyAcwr(acwrValue: number): AcwrBand {
  if (acwrValue > 1.5) return "red";
  if (acwrValue > 1.3) return "amber";
  return "green";
}

export function trainingLoad(sessionRpe: number, durationMinutes: number): number {
  return sessionRpe * durationMinutes;
}

// ============================================================
// §7.8 Weekly adherence score (0-100)
// ============================================================

export interface AdherenceInput {
  kcalWithinTargetRatio: number; // 0..1
  proteinHitRatio: number; // 0..1
  sessionsDone: number;
  sessionsPlanned: number;
  runsDone: number;
  runsPlanned: number;
  weighInsLogged: number;
  weighInsExpected: number;
  habitsCompletionRatio: number; // 0..1
}

const clampRatio = (n: number) => Math.max(0, Math.min(1, n));
const safeRatio = (done: number, planned: number) => (planned <= 0 ? 1 : clampRatio(done / planned));

export function adherenceScore(input: AdherenceInput): number {
  const kcalPts = clampRatio(input.kcalWithinTargetRatio) * 25;
  const proteinPts = clampRatio(input.proteinHitRatio) * 25;
  const sessionsPts = safeRatio(input.sessionsDone, input.sessionsPlanned) * 20;
  const runsPts = safeRatio(input.runsDone, input.runsPlanned) * 15;
  const weighInPts = safeRatio(input.weighInsLogged, input.weighInsExpected) * 10;
  const habitsPts = clampRatio(input.habitsCompletionRatio) * 5;
  return kcalPts + proteinPts + sessionsPts + runsPts + weighInPts + habitsPts;
}

export type AdherenceBand = "dialled_in" | "solid" | "slipping" | "plan_not_problem";

export function classifyAdherence(score: number): AdherenceBand {
  if (score >= 85) return "dialled_in";
  if (score >= 70) return "solid";
  if (score >= 55) return "slipping";
  return "plan_not_problem";
}
