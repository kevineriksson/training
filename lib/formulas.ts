import { differenceInCalendarDays } from "date-fns";

// ============================================================
// §7.1 Lean mass
// ============================================================

export function leanMassKg(weightKg: number, bodyFatPct: number): number {
  return weightKg * (1 - bodyFatPct / 100);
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
