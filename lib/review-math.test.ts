import { describe, expect, it } from "vitest";
import {
  liftChanges,
  nextWeekKm,
  skipPatterns,
  zoneDistribution,
} from "./review-math";

describe("skipPatterns", () => {
  const sessions = [
    { date: "2026-08-01", wasSkipped: true, skipReason: "Time" }, // Saturday
    { date: "2026-08-08", wasSkipped: true, skipReason: "Motivation" }, // Saturday
    { date: "2026-08-15", wasSkipped: true, skipReason: "Time" }, // Saturday
    { date: "2026-08-03", wasSkipped: false, skipReason: null }, // Monday
    { date: "2026-08-10", wasSkipped: false, skipReason: null }, // Monday
    { date: "2026-08-17", wasSkipped: false, skipReason: null }, // Monday
  ];

  it("ranks reasons by frequency", () => {
    expect(skipPatterns(sessions).byReason).toEqual([
      { reason: "Time", count: 2 },
      { reason: "Motivation", count: 1 },
    ]);
  });

  it("finds the weekday that actually gets skipped", () => {
    const worst = skipPatterns(sessions).worstWeekday;
    expect(worst?.weekday).toBe(6); // Saturday, Monday-first numbering
    expect(worst?.ratio).toBe(1);
    expect(worst?.skipped).toBe(3);
  });

  it("does not call a single skip a pattern (boundary: needs 3+ sessions on that day)", () => {
    const worst = skipPatterns([{ date: "2026-08-01", wasSkipped: true, skipReason: "Time" }]).worstWeekday;
    expect(worst).toBeNull();
  });

  it("returns nothing to flag when nothing was skipped", () => {
    const clean = skipPatterns([
      { date: "2026-08-03", wasSkipped: false, skipReason: null },
      { date: "2026-08-10", wasSkipped: false, skipReason: null },
      { date: "2026-08-17", wasSkipped: false, skipReason: null },
    ]);
    expect(clean.byReason).toEqual([]);
    expect(clean.worstWeekday).toBeNull();
  });

  it("handles no sessions (boundary)", () => {
    expect(skipPatterns([]).worstWeekday).toBeNull();
  });
});

describe("zoneDistribution", () => {
  // 24 year old: HRmax ~191, resting 60 -> Z3 starts at (191-60)*0.7+60 = 151.7 bpm
  const HR_MAX = 191;
  const HR_REST = 60;

  it("counts only Z3+ time as hard", () => {
    const dist = zoneDistribution(
      [
        { durationS: 1800, avgHr: 140 }, // easy
        { durationS: 600, avgHr: 165 }, // hard
      ],
      HR_MAX,
      HR_REST
    );
    expect(dist.totalSeconds).toBe(2400);
    expect(dist.hardSeconds).toBe(600);
    expect(dist.hardShare).toBeCloseTo(0.25, 5);
  });

  it("boundary: exactly 25% hard is not flagged, above it is", () => {
    const at = zoneDistribution([{ durationS: 1800, avgHr: 140 }, { durationS: 600, avgHr: 165 }], HR_MAX, HR_REST);
    expect(at.tooMuchHard).toBe(false);
    const over = zoneDistribution([{ durationS: 1000, avgHr: 140 }, { durationS: 600, avgHr: 165 }], HR_MAX, HR_REST);
    expect(over.tooMuchHard).toBe(true);
  });

  it("never counts runs without HR data as hard", () => {
    const dist = zoneDistribution([{ durationS: 1800, avgHr: null }], HR_MAX, HR_REST);
    expect(dist.hardSeconds).toBe(0);
    expect(dist.tooMuchHard).toBe(false);
  });

  it("handles a week with no runs (boundary: no division by zero)", () => {
    const dist = zoneDistribution([], HR_MAX, HR_REST);
    expect(dist.hardShare).toBe(0);
    expect(dist.tooMuchHard).toBe(false);
  });
});

describe("nextWeekKm", () => {
  it("adds at most 10% in a normal week", () => {
    expect(nextWeekKm(20, 1).suggestedKm).toBeCloseTo(22, 5);
    expect(nextWeekKm(20, 1).isDownWeek).toBe(false);
  });

  it("pulls every fourth week back to ~70%", () => {
    const plan = nextWeekKm(20, 4);
    expect(plan.isDownWeek).toBe(true);
    expect(plan.suggestedKm).toBeCloseTo(14, 5);
  });

  it("week 0 is never a down week (boundary: no previous block to deload from)", () => {
    expect(nextWeekKm(17, 0).isDownWeek).toBe(false);
  });
});

describe("liftChanges", () => {
  it("computes percentage change per lift and puts the worst first", () => {
    const changes = liftChanges([
      { exerciseName: "Squat", points: [{ date: "2026-08-17", e1rm: 140 }, { date: "2026-08-21", e1rm: 145 }] },
      { exerciseName: "Incline Press", points: [{ date: "2026-08-17", e1rm: 100 }, { date: "2026-08-20", e1rm: 94 }] },
    ]);
    expect(changes[0].exerciseName).toBe("Incline Press");
    expect(changes[0].deltaPct).toBeCloseTo(-6, 5);
    expect(changes[1].deltaPct).toBeCloseTo(3.571, 2);
  });

  it("skips lifts with a single data point — no change to report yet (boundary)", () => {
    expect(liftChanges([{ exerciseName: "Squat", points: [{ date: "2026-08-17", e1rm: 140 }] }])).toEqual([]);
  });

  it("handles no series at all (boundary)", () => {
    expect(liftChanges([])).toEqual([]);
  });
});
