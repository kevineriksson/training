import { describe, expect, it } from "vitest";
import { classifyMuscle, classifyVolume, weeklyHardSetsByMuscle, MIN_MAX_VOLUME_BANDS } from "./volume";

describe("classifyMuscle", () => {
  it.each([
    ["Barbell Incline Press", "chest"],
    ["Pec Deck", "chest"],
    ["Machine Chest Press", "chest"],
    ["Cable Flye", "chest"],
    ["Pull-Up (Wide Grip)", "back"],
    ["Chest-Supported T-Bar Row", "back"],
    ["Close-Grip Lat Pulldown", "back"],
    ["Kelso Shrug", "traps"],
    ["Machine Shrug", "traps"],
    ["Cable Shrug-In", "traps"],
    ["High-Cable Lateral Raise", "sideDelts"],
    ["Machine Lateral Raise", "sideDelts"],
    ["EZ-Bar Preacher Curl", "biceps"],
    ["Bayesian Cable Curl", "biceps"],
    ["DB Hammer Curl", "biceps"],
    ["Triceps Pressdown", "triceps"],
    ["Skull Crusher", "triceps"],
    ["Smith Machine JM Press", "triceps"],
    ["Close-Grip Dip", "triceps"],
    ["Squat (Your Choice)", "quads"],
    ["Leg Press", "quads"],
    ["Smith Machine Lunge", "quads"],
    ["Leg Extension", "quads"],
    ["Sissy Squat", "quads"],
    ["Barbell RDL", "hamstrings"],
    ["Lying Leg Curl", "hamstrings"],
    ["Nordic Ham Curl", "hamstrings"],
    ["Machine Hip Thrust", "glutes"],
    ["45° Hyperextension", "glutes"],
    ["Standing Calf Raise", "calves"],
    ["Leg Press Calf Press", "calves"],
    ["Cable Crunch", "abs"],
    ["Dragon Flag", "abs"],
    ["Lying Leg Raise", "abs"],
    ["Machine Hip Abduction", "abductors"],
    ["Cable Wrist Curl", "forearms"],
    ["Modified Zottman Curl", "forearms"],
    ["Dead Hang (optional)", "forearms"],
  ])("classifies %s as %s", (name, expected) => {
    expect(classifyMuscle(name)).toBe(expected);
  });

  // These are the ordering traps: a broad rule would swallow them if it ran first.
  it("'1-Arm Reverse Pec Deck' is rear delts, not chest", () => {
    expect(classifyMuscle("1-Arm Reverse Pec Deck")).toBe("rearDelts");
    expect(classifyMuscle("Pec Deck")).toBe("chest");
  });

  it("'Lying Reverse DB Flye' is rear delts, not chest", () => {
    expect(classifyMuscle("Lying Reverse DB Flye")).toBe("rearDelts");
    expect(classifyMuscle("DB Flye")).toBe("chest");
  });

  it("'Reverse Cable Crossover' is rear delts", () => {
    expect(classifyMuscle("Reverse Cable Crossover")).toBe("rearDelts");
  });

  it("wrist and Zottman curls are forearms, not biceps", () => {
    expect(classifyMuscle("Cable Wrist Extension")).toBe("forearms");
    expect(classifyMuscle("DB Wrist Curl")).toBe("forearms");
    expect(classifyMuscle("Barbell Curl")).toBe("biceps");
  });

  it("'Reverse Nordic' is quads while 'Nordic Ham Curl' is hamstrings", () => {
    expect(classifyMuscle("Reverse Nordic")).toBe("quads");
    expect(classifyMuscle("Nordic Ham Curl")).toBe("hamstrings");
  });

  it("'Close-Grip Bench Press' is triceps, not chest", () => {
    expect(classifyMuscle("Close-Grip Bench Press")).toBe("triceps");
    expect(classifyMuscle("DB Bench Press")).toBe("chest");
  });

  it("returns null for something it genuinely can't attribute", () => {
    expect(classifyMuscle("Underwater Basket Weaving")).toBeNull();
  });
});

describe("weeklyHardSetsByMuscle", () => {
  it("counts working sets per muscle and ignores warm-ups", () => {
    const counts = weeklyHardSetsByMuscle([
      { exerciseName: "Barbell Incline Press", isWarmup: true },
      { exerciseName: "Barbell Incline Press", isWarmup: false },
      { exerciseName: "Barbell Incline Press", isWarmup: false },
      { exerciseName: "Pec Deck", isWarmup: false },
      { exerciseName: "Pull-Up (Wide Grip)", isWarmup: false },
    ]);
    expect(counts).toEqual({ chest: 3, back: 1 });
  });

  it("returns an empty tally for no sets (boundary: nothing logged yet)", () => {
    expect(weeklyHardSetsByMuscle([])).toEqual({});
  });

  it("silently drops sets it can't attribute rather than inventing a bucket", () => {
    expect(weeklyHardSetsByMuscle([{ exerciseName: "Mystery Movement", isWarmup: false }])).toEqual({});
  });
});

describe("classifyVolume against the Min-Max low-volume band", () => {
  it("uses the program's own low-volume band (2-8) by default, not a generic default", () => {
    expect(MIN_MAX_VOLUME_BANDS.low).toEqual([2, 8]);
  });

  it("classifies under / in-band / over", () => {
    expect(classifyVolume(1)).toBe("under");
    expect(classifyVolume(5)).toBe("in_band");
    expect(classifyVolume(9)).toBe("over");
  });

  it("boundary: the band edges are inclusive", () => {
    expect(classifyVolume(2)).toBe("in_band");
    expect(classifyVolume(8)).toBe("in_band");
  });

  it("zero logged sets reads as under, not as a missing value", () => {
    expect(classifyVolume(0)).toBe("under");
  });
});
