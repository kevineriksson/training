export interface Macros {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

export const ZERO_MACROS: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };

export interface FoodPer100g {
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number | null;
}

export function macrosFor(food: FoodPer100g, grams: number): Macros {
  const factor = grams / 100;
  return {
    kcal: food.kcalPer100g * factor,
    proteinG: food.proteinPer100g * factor,
    carbsG: food.carbsPer100g * factor,
    fatG: food.fatPer100g * factor,
    fiberG: (food.fiberPer100g ?? 0) * factor,
  };
}

export function sumMacros(entries: Macros[]): Macros {
  return entries.reduce<Macros>(
    (total, m) => ({
      kcal: total.kcal + m.kcal,
      proteinG: total.proteinG + m.proteinG,
      carbsG: total.carbsG + m.carbsG,
      fatG: total.fatG + m.fatG,
      fiberG: total.fiberG + m.fiberG,
    }),
    { ...ZERO_MACROS }
  );
}

// ============================================================
// Targets — append-only, so a historical day always scores against
// the target that was live on that day, not today's.
// ============================================================

export interface TargetPeriodLike {
  effectiveFrom: string; // ISO date
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** Latest period whose effectiveFrom is on or before `date`. Null when no target was set yet. */
export function resolveTargetForDate(date: string, periods: TargetPeriodLike[]): TargetPeriodLike | null {
  let resolved: TargetPeriodLike | null = null;
  for (const period of periods) {
    if (period.effectiveFrom <= date && (!resolved || period.effectiveFrom > resolved.effectiveFrom)) {
      resolved = period;
    }
  }
  return resolved;
}

export type DayType = "training" | "rest";

/**
 * Calorie cycling: same weekly total, shifted toward training days. Protein is held constant
 * because it's the muscle-protective variable; fat gives way and carbs take the surplus.
 *
 * A rest day at the flat target is an overshoot, not a hit — which is why each day scores
 * against its own target rather than a single weekly number.
 */
export function cycledTarget(
  flat: TargetPeriodLike,
  dayType: DayType,
  trainingDaysPerWeek = 5,
  restDaysPerWeek = 2,
  trainingBoostPct = 0.05
): Omit<TargetPeriodLike, "effectiveFrom"> {
  const totalDays = trainingDaysPerWeek + restDaysPerWeek;
  const trainingKcal = flat.kcal * (1 + trainingBoostPct);
  const restKcal =
    restDaysPerWeek === 0
      ? trainingKcal
      : (flat.kcal * totalDays - trainingKcal * trainingDaysPerWeek) / restDaysPerWeek;

  const kcal = dayType === "training" ? trainingKcal : restKcal;
  const proteinG = flat.proteinG; // constant by design
  // Fat flexes with the day, then carbs absorb whatever kcal remain.
  const fatG = dayType === "training" ? flat.fatG * 0.9 : flat.fatG * 1.15;
  const carbsG = Math.max(0, (kcal - 4 * proteinG - 9 * fatG) / 4);

  return { kcal, proteinG, carbsG, fatG };
}

export interface RemainingMacros {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export function remainingMacros(target: RemainingMacros, consumed: Macros): RemainingMacros {
  return {
    kcal: target.kcal - consumed.kcal,
    proteinG: target.proteinG - consumed.proteinG,
    carbsG: target.carbsG - consumed.carbsG,
    fatG: target.fatG - consumed.fatG,
  };
}

// ============================================================
// Day scoring — feeds the §7.8 adherence components
// ============================================================

export const KCAL_HIT_TOLERANCE = 150;
export const PROTEIN_HIT_RATIO = 0.95;

export function isKcalOnTarget(consumedKcal: number, targetKcal: number, tolerance = KCAL_HIT_TOLERANCE): boolean {
  return Math.abs(consumedKcal - targetKcal) <= tolerance;
}

export function isProteinHit(consumedProteinG: number, targetProteinG: number): boolean {
  if (targetProteinG <= 0) return true;
  return consumedProteinG >= targetProteinG * PROTEIN_HIT_RATIO;
}

// ============================================================
// §10.7 Protein pacing — four feedings of 40-50g beats one big hit
// ============================================================

export interface ProteinPacing {
  totalProteinG: number;
  largestMealProteinG: number;
  largestMealShare: number;
  isFrontLoaded: boolean;
}

export function proteinPacing(proteinBySlot: number[]): ProteinPacing {
  const totalProteinG = proteinBySlot.reduce((sum, p) => sum + p, 0);
  const largestMealProteinG = proteinBySlot.length > 0 ? Math.max(...proteinBySlot) : 0;
  const largestMealShare = totalProteinG > 0 ? largestMealProteinG / totalProteinG : 0;
  return {
    totalProteinG,
    largestMealProteinG,
    largestMealShare,
    // Flag only when there's real protein logged; one 30g meal early in the day isn't a problem.
    isFrontLoaded: totalProteinG > 0 && largestMealShare > 0.5,
  };
}

// ============================================================
// Planned vs actual — a meal plan with no comparison is decoration (§10.1)
// ============================================================

export interface PlannedActualDiff {
  planned: Macros;
  actual: Macros;
  kcalDeltaPct: number;
  compliancePct: number;
}

/**
 * Compliance is scored per macro as "how close did actual land to planned", averaged.
 * Overshooting is penalised the same as undershooting — 3000 kcal against a 2400 plan is not
 * compliance, and neither is 1800.
 */
export function plannedVsActual(planned: Macros, actual: Macros): PlannedActualDiff {
  const axes: (keyof Macros)[] = ["kcal", "proteinG", "carbsG", "fatG"];
  const scores = axes.map((axis) => {
    const target = planned[axis];
    if (target <= 0) return actual[axis] === 0 ? 1 : 0;
    const ratio = Math.abs(actual[axis] - target) / target;
    return Math.max(0, 1 - ratio);
  });

  return {
    planned,
    actual,
    kcalDeltaPct: planned.kcal > 0 ? ((actual.kcal - planned.kcal) / planned.kcal) * 100 : 0,
    compliancePct: (scores.reduce((a, b) => a + b, 0) / scores.length) * 100,
  };
}
