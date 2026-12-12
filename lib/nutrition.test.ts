import { describe, expect, it } from "vitest";
import {
  cycledTarget,
  isKcalOnTarget,
  isProteinHit,
  macrosFor,
  plannedVsActual,
  proteinPacing,
  remainingMacros,
  resolveTargetForDate,
  sumMacros,
  ZERO_MACROS,
  type Macros,
  type TargetPeriodLike,
} from "./nutrition";

// Seeded start from build spec §7.3: 2400 kcal / 180g protein / 240g carbs / 80g fat
const FLAT: TargetPeriodLike = { effectiveFrom: "2026-08-31", kcal: 2400, proteinG: 180, carbsG: 240, fatG: 80 };

const CHICKEN = { kcalPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatPer100g: 3.6, fiberPer100g: 0 };
const OATS = { kcalPer100g: 379, proteinPer100g: 13.2, carbsPer100g: 67.7, fatPer100g: 6.5, fiberPer100g: 10.1 };

describe("macrosFor", () => {
  it("scales per-100g values by grams", () => {
    const m = macrosFor(CHICKEN, 200);
    expect(m.kcal).toBeCloseTo(330, 5);
    expect(m.proteinG).toBeCloseTo(62, 5);
    expect(m.fatG).toBeCloseTo(7.2, 5);
  });

  it("handles a partial serving", () => {
    const m = macrosFor(OATS, 40);
    expect(m.kcal).toBeCloseTo(151.6, 4);
    expect(m.fiberG).toBeCloseTo(4.04, 4);
  });

  it("returns zeros for zero grams (boundary)", () => {
    expect(macrosFor(CHICKEN, 0)).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 });
  });

  it("treats missing fibre as zero rather than NaN", () => {
    expect(macrosFor({ ...CHICKEN, fiberPer100g: null }, 100).fiberG).toBe(0);
  });
});

describe("sumMacros", () => {
  it("adds a day's entries", () => {
    const total = sumMacros([macrosFor(CHICKEN, 200), macrosFor(OATS, 100)]);
    expect(total.kcal).toBeCloseTo(330 + 379, 4);
    expect(total.proteinG).toBeCloseTo(62 + 13.2, 4);
  });

  it("an empty day sums to zero, not NaN (boundary)", () => {
    expect(sumMacros([])).toEqual(ZERO_MACROS);
  });
});

describe("resolveTargetForDate", () => {
  const periods: TargetPeriodLike[] = [
    { effectiveFrom: "2026-08-31", kcal: 2400, proteinG: 180, carbsG: 240, fatG: 80 },
    { effectiveFrom: "2026-09-21", kcal: 2250, proteinG: 180, carbsG: 200, fatG: 78 },
  ];

  it("uses the period live on that day", () => {
    expect(resolveTargetForDate("2026-09-01", periods)?.kcal).toBe(2400);
    expect(resolveTargetForDate("2026-09-25", periods)?.kcal).toBe(2250);
  });

  it("a day before any target has none (boundary)", () => {
    expect(resolveTargetForDate("2026-08-01", periods)).toBeNull();
  });

  it("the effectiveFrom day itself uses the new target (boundary: inclusive)", () => {
    expect(resolveTargetForDate("2026-09-21", periods)?.kcal).toBe(2250);
  });

  it("a historical day keeps its old target after a new one is appended", () => {
    // This is the whole point of the table being append-only.
    expect(resolveTargetForDate("2026-09-20", periods)?.kcal).toBe(2400);
  });

  it("returns null with no periods at all (boundary)", () => {
    expect(resolveTargetForDate("2026-09-01", [])).toBeNull();
  });
});

describe("cycledTarget", () => {
  it("preserves the weekly total across 5 training and 2 rest days", () => {
    const training = cycledTarget(FLAT, "training");
    const rest = cycledTarget(FLAT, "rest");
    expect(training.kcal * 5 + rest.kcal * 2).toBeCloseTo(FLAT.kcal * 7, 4);
  });

  it("puts more kcal on training days, roughly matching the seeded example", () => {
    expect(cycledTarget(FLAT, "training").kcal).toBeCloseTo(2520, -2);
    expect(cycledTarget(FLAT, "rest").kcal).toBeCloseTo(2100, -2);
  });

  it("holds protein constant — it's the muscle-protective variable", () => {
    expect(cycledTarget(FLAT, "training").proteinG).toBe(FLAT.proteinG);
    expect(cycledTarget(FLAT, "rest").proteinG).toBe(FLAT.proteinG);
  });

  it("lowers fat and raises carbs on training days", () => {
    const training = cycledTarget(FLAT, "training");
    const rest = cycledTarget(FLAT, "rest");
    expect(training.fatG).toBeLessThan(rest.fatG);
    expect(training.carbsG).toBeGreaterThan(rest.carbsG);
  });

  it("never returns negative carbs when protein and fat already exceed the day's kcal (boundary)", () => {
    const tight: TargetPeriodLike = { effectiveFrom: "2026-08-31", kcal: 1000, proteinG: 180, carbsG: 0, fatG: 80 };
    expect(cycledTarget(tight, "rest").carbsG).toBe(0);
  });
});

describe("remainingMacros", () => {
  it("subtracts what's been eaten", () => {
    const consumed: Macros = { kcal: 1800, proteinG: 140, carbsG: 180, fatG: 60, fiberG: 20 };
    const remaining = remainingMacros(FLAT, consumed);
    expect(remaining.kcal).toBe(600);
    expect(remaining.proteinG).toBe(40);
  });

  it("goes negative when over — the UI needs to show an overshoot, not clamp it", () => {
    const consumed: Macros = { kcal: 2600, proteinG: 200, carbsG: 300, fatG: 90, fiberG: 30 };
    expect(remainingMacros(FLAT, consumed).kcal).toBe(-200);
  });
});

describe("day scoring", () => {
  it("counts a day within ±150 kcal as on target", () => {
    expect(isKcalOnTarget(2400, 2400)).toBe(true);
    expect(isKcalOnTarget(2520, 2400)).toBe(true);
    expect(isKcalOnTarget(2260, 2400)).toBe(true);
  });

  it("boundary: exactly 150 kcal off still counts, 151 does not", () => {
    expect(isKcalOnTarget(2550, 2400)).toBe(true);
    expect(isKcalOnTarget(2551, 2400)).toBe(false);
  });

  it("counts protein at or above 95% of target as a hit", () => {
    expect(isProteinHit(171, 180)).toBe(true); // exactly 95%
    expect(isProteinHit(170.9, 180)).toBe(false);
    expect(isProteinHit(200, 180)).toBe(true);
  });

  it("treats a zero protein target as trivially hit (boundary)", () => {
    expect(isProteinHit(0, 0)).toBe(true);
  });
});

describe("proteinPacing", () => {
  it("flags a day where more than half the protein lands in one meal", () => {
    const pacing = proteinPacing([20, 120, 20, 20]);
    expect(pacing.totalProteinG).toBe(180);
    expect(pacing.largestMealProteinG).toBe(120);
    expect(pacing.isFrontLoaded).toBe(true);
  });

  it("does not flag four even feedings", () => {
    expect(proteinPacing([45, 45, 45, 45]).isFrontLoaded).toBe(false);
  });

  it("boundary: exactly half in one meal is not flagged", () => {
    expect(proteinPacing([90, 45, 45]).isFrontLoaded).toBe(false);
  });

  it("an empty day is not flagged (boundary: no division by zero)", () => {
    const pacing = proteinPacing([]);
    expect(pacing.largestMealShare).toBe(0);
    expect(pacing.isFrontLoaded).toBe(false);
  });
});

describe("plannedVsActual", () => {
  const planned: Macros = { kcal: 2400, proteinG: 180, carbsG: 240, fatG: 80, fiberG: 30 };

  it("scores a followed plan as ~100% compliance", () => {
    expect(plannedVsActual(planned, planned).compliancePct).toBeCloseTo(100, 4);
    expect(plannedVsActual(planned, planned).kcalDeltaPct).toBeCloseTo(0, 4);
  });

  it("penalises overshooting as much as undershooting", () => {
    const over: Macros = { kcal: 2880, proteinG: 216, carbsG: 288, fatG: 96, fiberG: 30 };
    const under: Macros = { kcal: 1920, proteinG: 144, carbsG: 192, fatG: 64, fiberG: 30 };
    expect(plannedVsActual(planned, over).compliancePct).toBeCloseTo(
      plannedVsActual(planned, under).compliancePct,
      4
    );
  });

  it("reports the kcal delta with a sign so the UI can say over or under", () => {
    const over: Macros = { ...planned, kcal: 2640 };
    expect(plannedVsActual(planned, over).kcalDeltaPct).toBeCloseTo(10, 4);
  });

  it("an unplanned day with real intake scores 0, not NaN (boundary)", () => {
    const eaten: Macros = { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 70, fiberG: 20 };
    const diff = plannedVsActual({ ...ZERO_MACROS }, eaten);
    expect(diff.compliancePct).toBe(0);
    expect(Number.isNaN(diff.kcalDeltaPct)).toBe(false);
  });

  it("nothing planned and nothing eaten is vacuously compliant (boundary)", () => {
    expect(plannedVsActual({ ...ZERO_MACROS }, { ...ZERO_MACROS }).compliancePct).toBe(100);
  });
});
