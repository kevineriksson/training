import { describe, expect, it } from "vitest";
import {
  acwr,
  adaptiveTdee,
  adherenceScore,
  applyKcalFloor,
  bmrKatchMcArdle,
  bmrMifflinMale,
  calorieCycling,
  carbsG,
  classifyAcwr,
  classifyAdherence,
  classifyRateOfLoss,
  computeTrendWeight,
  epley1RM,
  estKcalRunning,
  fatG,
  fatigueFlag,
  ffmi,
  hrMax,
  hrZoneBounds,
  karvonenTargetHr,
  leanMassKg,
  navyBodyFatPctMale,
  normalizedFfmi,
  paceSecPerKm,
  proteinG,
  recommendAdjustment,
  suggestNextTarget,
  targetKcal,
  targetWeeklyLossKgRange,
  tdeeDivergence,
  tdeeStatic,
  trainingLoad,
} from "./formulas";

// Profile from build spec §0: 82kg / 186cm / 24y / 20% BF (uncertain range 18-22%)
const PROFILE = { weightKg: 82, heightCm: 186, age: 24, bodyFatPct: 20 };

describe("§7.1 Energy", () => {
  it("Mifflin-St Jeor male ≈ 1868 kcal at profile", () => {
    expect(bmrMifflinMale(PROFILE.weightKg, PROFILE.heightCm, PROFILE.age)).toBeCloseTo(1867.5, 1);
  });

  it("Katch-McArdle ≈ 1787 kcal at profile", () => {
    const lean = leanMassKg(PROFILE.weightKg, PROFILE.bodyFatPct);
    expect(lean).toBeCloseTo(65.6, 1);
    expect(bmrKatchMcArdle(lean)).toBeCloseTo(1787, 0);
  });

  it("static TDEE at 1.6x activity multiplier lands roughly in the 2860-2990 band", () => {
    const mifflin = bmrMifflinMale(PROFILE.weightKg, PROFILE.heightCm, PROFILE.age);
    const katch = bmrKatchMcArdle(leanMassKg(PROFILE.weightKg, PROFILE.bodyFatPct));
    expect(tdeeStatic(mifflin, 1.6)).toBeGreaterThanOrEqual(2850);
    expect(tdeeStatic(mifflin, 1.6)).toBeLessThanOrEqual(3000);
    expect(tdeeStatic(katch, 1.6)).toBeGreaterThanOrEqual(2850);
    expect(tdeeStatic(katch, 1.6)).toBeLessThanOrEqual(3000);
  });

  it("adaptive TDEE folds trend-weight change into observed intake", () => {
    // losing 0.5kg over 14 days while eating 2400kcal/day implies a bigger true deficit than logged
    expect(adaptiveTdee(2400, -0.5, 14)).toBeCloseTo(2125, 0);
  });

  it("adaptive TDEE with zero weight change equals mean intake (boundary: no trend movement)", () => {
    expect(adaptiveTdee(2400, 0, 14)).toBe(2400);
  });

  it("flags divergence only past 300kcal", () => {
    expect(tdeeDivergence(2900, 2890).diverged).toBe(false);
    expect(tdeeDivergence(3300, 2890).diverged).toBe(true);
  });
});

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

describe("§7.3 Macros", () => {
  it("target kcal at TDEE~2890, 17% deficit ≈ 2400", () => {
    expect(targetKcal(2890, 0.17)).toBeCloseTo(2398.7, 0);
  });

  it("protein at 2.2 g/kg ≈ 180g for the seeded profile", () => {
    expect(proteinG(82)).toBeCloseTo(180, -1);
  });

  it("protein floor of 1.8 g/kg binds when the multiplier drops below it", () => {
    expect(proteinG(82, 1.5, 1.8)).toBeCloseTo(82 * 1.8, 5);
  });

  it("fat at 1.0 g/kg ≈ 80g for the seeded profile", () => {
    expect(fatG(82)).toBeCloseTo(80, -1);
  });

  it("fat floor of 0.6 g/kg binds when the multiplier drops below it", () => {
    expect(fatG(82, 0.4, 0.6)).toBeCloseTo(82 * 0.6, 5);
  });

  it("carbs fill the remainder: 2400kcal / 180g protein / 80g fat -> 240g carbs", () => {
    expect(carbsG(2400, 180, 80)).toBeCloseTo(240, 0);
  });

  it("carbs never go negative when protein+fat alone exceed target kcal (boundary)", () => {
    expect(carbsG(1000, 180, 80)).toBe(0);
  });

  it("calorie cycling preserves the exact weekly total", () => {
    const { trainingDayKcal, restDayKcal } = calorieCycling(2400, 5, 2);
    const weeklyTotal = trainingDayKcal * 5 + restDayKcal * 2;
    expect(weeklyTotal).toBeCloseTo(2400 * 7, 5);
  });

  it("calorie cycling shifts toward training days, roughly matching the seeded example", () => {
    const { trainingDayKcal, restDayKcal } = calorieCycling(2400, 5, 2);
    expect(trainingDayKcal).toBeCloseTo(2530, -2);
    expect(restDayKcal).toBeCloseTo(2075, -2);
  });

  it("calorie cycling with zero rest days just returns the training-day figure (boundary)", () => {
    const { trainingDayKcal, restDayKcal } = calorieCycling(2400, 7, 0);
    expect(restDayKcal).toBe(trainingDayKcal);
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

  it("too fast -> add 150kcal of carbs", () => {
    const result = recommendAdjustment({
      rateClass: "too_fast",
      consecutiveTooSlowWeeks: 0,
      stepsAlreadyIncreased: false,
      waistTrendDown: false,
      currentKcal: 2400,
      bmr: 1787,
    });
    expect(result.action).toBe("add_carbs");
    expect(result.deltaKcal).toBeCloseTo(150, 5);
  });

  it("in band -> hold", () => {
    const result = recommendAdjustment({
      rateClass: "in_band",
      consecutiveTooSlowWeeks: 0,
      stepsAlreadyIncreased: false,
      waistTrendDown: false,
      currentKcal: 2400,
      bmr: 1787,
    });
    expect(result.action).toBe("hold");
  });

  it("too slow for two weeks and steps not yet increased -> add steps before cutting food", () => {
    const result = recommendAdjustment({
      rateClass: "too_slow",
      consecutiveTooSlowWeeks: 2,
      stepsAlreadyIncreased: false,
      waistTrendDown: false,
      currentKcal: 2400,
      bmr: 1787,
    });
    expect(result.action).toBe("add_steps");
  });

  it("too slow for two weeks, steps already increased -> subtract 150 kcal", () => {
    const result = recommendAdjustment({
      rateClass: "too_slow",
      consecutiveTooSlowWeeks: 2,
      stepsAlreadyIncreased: true,
      waistTrendDown: false,
      currentKcal: 2400,
      bmr: 1787,
    });
    expect(result.action).toBe("subtract_kcal");
    expect(result.deltaKcal).toBeCloseTo(-150, 5);
  });

  it("flat scale but waist trending down -> hold and name the recomposition", () => {
    const result = recommendAdjustment({
      rateClass: "too_slow",
      consecutiveTooSlowWeeks: 2,
      stepsAlreadyIncreased: true,
      waistTrendDown: true,
      currentKcal: 2400,
      bmr: 1787,
    });
    expect(result.action).toBe("hold_recomposition");
  });

  it("hard floor: never recommends below BMR * 1.1 even after a cut", () => {
    expect(applyKcalFloor(1800, 1787)).toBeCloseTo(1965.7, 1);
    expect(applyKcalFloor(2200, 1787)).toBe(2200);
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

describe("§7.8 Weekly adherence score", () => {
  it("perfect week scores 100", () => {
    const score = adherenceScore({
      kcalWithinTargetRatio: 1,
      proteinHitRatio: 1,
      sessionsDone: 5,
      sessionsPlanned: 5,
      runsDone: 3,
      runsPlanned: 3,
      weighInsLogged: 7,
      weighInsExpected: 7,
      habitsCompletionRatio: 1,
    });
    expect(score).toBeCloseTo(100, 5);
  });

  it("zero logged data with nothing planned doesn't penalize the unplanned components (boundary)", () => {
    const score = adherenceScore({
      kcalWithinTargetRatio: 0,
      proteinHitRatio: 0,
      sessionsDone: 0,
      sessionsPlanned: 0,
      runsDone: 0,
      runsPlanned: 0,
      weighInsLogged: 0,
      weighInsExpected: 0,
      habitsCompletionRatio: 0,
    });
    // kcal(0) + protein(0) + sessions(20, nothing planned) + runs(15, nothing planned)
    // + weighins(10, nothing expected) + habits(0) = 45
    expect(score).toBeCloseTo(45, 5);
  });

  it("classifies adherence bands at their boundaries", () => {
    expect(classifyAdherence(85)).toBe("dialled_in");
    expect(classifyAdherence(84.9)).toBe("solid");
    expect(classifyAdherence(70)).toBe("solid");
    expect(classifyAdherence(69.9)).toBe("slipping");
    expect(classifyAdherence(55)).toBe("slipping");
    expect(classifyAdherence(54.9)).toBe("plan_not_problem");
  });
});
