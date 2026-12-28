import { describe, expect, it } from "vitest";
import {
  acwr,
  classifyAcwr,
  classifyRateOfLoss,
  computeTrendWeight,
  epley1RM,
  estKcalRunning,
  fatigueFlag,
  ffmi,
  hrMax,
  hrZoneBounds,
  karvonenTargetHr,
  leanMassKg,
  navyBodyFatPctMale,
  normalizedFfmi,
  paceSecPerKm,
  suggestNextTarget,
  targetWeeklyLossKgRange,
  trainingLoad,
} from "./formulas";

describe("§7.2 Trend weight (20% EMA)", () => {
  it("one data point: trend equals the single raw weight (boundary)", () => {
    const points = computeTrendWeight([{ date: "2026-08-31", weightKg: 82 }]);
    expect(points).toHaveLength(1);
    expect(points[0].trendKg).toBe(82);
    expect(points[0].gapDaysSincePrevious).toBeNull();
    expect(points[0].breaksLine).toBe(false);
  });

  it("zero data points returns an empty series (boundary)", () => {
    expect(computeTrendWeight([])).toEqual([]);
  });

  it("applies the recurrence trend[i] = trend[i-1] + 0.2*(weight[i]-trend[i-1])", () => {
    const points = computeTrendWeight([
      { date: "2026-08-31", weightKg: 82.0 },
      { date: "2026-09-01", weightKg: 81.5 },
      { date: "2026-09-02", weightKg: 82.2 },
    ]);
    expect(points[0].trendKg).toBeCloseTo(82.0, 5);
    expect(points[1].trendKg).toBeCloseTo(82.0 + 0.2 * (81.5 - 82.0), 5);
    expect(points[2].trendKg).toBeCloseTo(points[1].trendKg + 0.2 * (82.2 - points[1].trendKg), 5);
  });

  it("a 3-day gap still carries the line forward (boundary: exactly at the break threshold)", () => {
    const points = computeTrendWeight([
      { date: "2026-08-31", weightKg: 82 },
      { date: "2026-09-03", weightKg: 81.8 }, // 3 days later
    ]);
    expect(points[1].gapDaysSincePrevious).toBe(3);
    expect(points[1].breaksLine).toBe(false);
  });

  it("a 4-day gap breaks the line", () => {
    const points = computeTrendWeight([
      { date: "2026-08-31", weightKg: 82 },
      { date: "2026-09-04", weightKg: 81.8 }, // 4 days later
    ]);
    expect(points[1].gapDaysSincePrevious).toBe(4);
    expect(points[1].breaksLine).toBe(true);
  });
});

describe("§7.4 Rate-of-loss guardrails", () => {
  it("target weekly loss band at 82kg ≈ 0.41-0.62 kg/wk", () => {
    const { low, high } = targetWeeklyLossKgRange(82);
    expect(low).toBeCloseTo(0.41, 2);
    expect(high).toBeCloseTo(0.615, 2);
  });

  it("classifies too fast above 0.75%/wk", () => {
    expect(classifyRateOfLoss(-1.0)).toBe("too_fast");
  });

  it("classifies in-band between the thresholds", () => {
    expect(classifyRateOfLoss(-0.5)).toBe("in_band");
  });

  it("classifies too slow below 0.25%/wk", () => {
    expect(classifyRateOfLoss(-0.1)).toBe("too_slow");
  });

  it("boundary: exactly 0.75% is in-band, not too-fast", () => {
    expect(classifyRateOfLoss(-0.75)).toBe("in_band");
  });

  it("boundary: exactly 0.25% is in-band, not too-slow", () => {
    expect(classifyRateOfLoss(-0.25)).toBe("in_band");
  });
});

describe("§7.5 Body composition", () => {
  it("Navy BF% formula computes a plausible estimate", () => {
    // waist 85cm, neck 38cm, height 186cm (illustrative, not the seeded profile's unknown waist)
    expect(navyBodyFatPctMale(85, 38, 186)).toBeCloseTo(15.14, 1);
  });

  it("FFMI ≈ 19.0 at the seeded profile (82kg, 20% BF, 1.86m)", () => {
    const lean = leanMassKg(82, 20);
    expect(ffmi(lean, 1.86)).toBeCloseTo(19.0, 1);
  });

  it("normalized FFMI is a no-op at the reference height of 1.8m (boundary)", () => {
    expect(normalizedFfmi(19.0, 1.8)).toBe(19.0);
  });
});

describe("§7.6 Strength progression", () => {
  it("Epley e1RM formula", () => {
    expect(epley1RM(80, 8)).toBeCloseTo(101.33, 1);
  });

  it("hit both sets within range -> suggest +1 rep (worked example: 80kg x8@1, 80kg x7@0, target 6-8 @ RIR 1/0)", () => {
    const suggestion = suggestNextTarget(
      [
        { weightKg: 80, reps: 8, actualRir: 1 },
        { weightKg: 80, reps: 7, actualRir: 0 },
      ],
      { repLow: 6, repHigh: 8, rirTargets: [1, 0] },
      true,
      false
    );
    expect(suggestion.action).toBe("add_rep");
  });

  it("hit repHigh at/below prescribed RIR on both sets -> increase load and reset to repLow", () => {
    const suggestion = suggestNextTarget(
      [
        { weightKg: 80, reps: 8, actualRir: 1 },
        { weightKg: 80, reps: 8, actualRir: 0 },
      ],
      { repLow: 6, repHigh: 8, rirTargets: [1, 0] },
      true,
      false
    );
    expect(suggestion.action).toBe("increase_load");
    expect(suggestion.loadMultiplier).toBeCloseTo(1.025, 5); // +2.5% upper body
    expect(suggestion.resetToRepLow).toBe(true);
  });

  it("lower body load increase uses +5% instead of +2.5%", () => {
    const suggestion = suggestNextTarget(
      [{ weightKg: 100, reps: 10, actualRir: 0 }],
      { repLow: 6, repHigh: 10, rirTargets: [0] },
      false,
      false
    );
    expect(suggestion.loadMultiplier).toBeCloseTo(1.05, 5);
  });

  it("missed repLow twice running -> decrease load 10%, regardless of this session's sets", () => {
    const suggestion = suggestNextTarget(
      [{ weightKg: 80, reps: 8, actualRir: 0 }],
      { repLow: 6, repHigh: 8, rirTargets: [0] },
      true,
      true
    );
    expect(suggestion.action).toBe("decrease_load");
    expect(suggestion.loadMultiplier).toBeCloseTo(0.9, 5);
  });

  it("fatigue flag fires on >5% e1RM drop across two consecutive weeks while trend weight falls", () => {
    expect(fatigueFlag([100, 96, 92], -0.5)).toBe(true);
  });

  it("fatigue flag does not fire at exactly 5% drop (boundary: 'more than 5%')", () => {
    expect(fatigueFlag([100, 97.5, 95], -0.5)).toBe(false);
  });

  it("fatigue flag does not fire if bodyweight isn't trending down", () => {
    expect(fatigueFlag([100, 96, 92], 0.2)).toBe(false);
  });
});

describe("§7.7 Running", () => {
  it("pace and estimated kcal", () => {
    expect(paceSecPerKm(1500, 5000)).toBe(300); // 5:00/km
    expect(estKcalRunning(82, 5000)).toBeCloseTo(424.76, 1);
  });

  it("HRmax ≈ 191bpm for a 24 year old", () => {
    expect(hrMax(24)).toBeCloseTo(191.2, 1);
  });

  it("Karvonen target HR at a given intensity", () => {
    expect(karvonenTargetHr(191, 60, 0.7)).toBeCloseTo((191 - 60) * 0.7 + 60, 5);
  });

  it("HR zone bounds are monotonically increasing", () => {
    const zones = hrZoneBounds(191, 60);
    expect(zones.z1[1]).toBe(zones.z2[0]);
    expect(zones.z2[1]).toBe(zones.z3[0]);
    expect(zones.z3[1]).toBe(zones.z4[0]);
    expect(zones.z4[1]).toBe(zones.z5[0]);
    expect(zones.z5[1]).toBeCloseTo(191, 5);
  });

  it("ACWR ratio against a 4-week rolling mean", () => {
    expect(acwr(20, [15, 16, 14, 15])).toBeCloseTo(20 / 15, 5);
  });

  it("week 1 has no 4-week baseline to compare against (boundary: required by acceptance criteria)", () => {
    expect(acwr(10, [])).toBeNull();
    expect(acwr(10, [0, 0, 0, 0])).toBeNull();
  });

  it("classifies ACWR bands", () => {
    expect(classifyAcwr(1.0)).toBe("green");
    expect(classifyAcwr(1.4)).toBe("amber");
    expect(classifyAcwr(1.6)).toBe("red");
  });

  it("boundary: exactly 1.3 is still green, exactly 1.5 is still amber", () => {
    expect(classifyAcwr(1.3)).toBe("green");
    expect(classifyAcwr(1.5)).toBe("amber");
  });

  it("training load = RPE * duration", () => {
    expect(trainingLoad(7, 45)).toBe(315);
  });
});
