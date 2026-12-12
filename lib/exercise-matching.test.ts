import { describe, expect, it } from "vitest";
import {
  AUTO_MATCH_THRESHOLD,
  autoMatch,
  hasConflictingTerms,
  normaliseExerciseName,
  searchLibrary,
  similarity,
  type LibraryExercise,
} from "./exercise-matching";

const lib = (name: string, id = name): LibraryExercise => ({
  id,
  name,
  primaryMuscles: [],
  equipment: null,
  images: [`${id}/0.jpg`, `${id}/1.jpg`],
});

describe("normaliseExerciseName", () => {
  it("expands the abbreviations Nippard's sheet uses", () => {
    expect(normaliseExerciseName("DB Incline Press")).toBe("dumbbell incline press");
    expect(normaliseExerciseName("EZ-Bar Curl")).toBe("e z bar curl");
    expect(normaliseExerciseName("Barbell RDL")).toBe("barbell romanian deadlift");
    expect(normaliseExerciseName("1-Arm Cable Pulldown")).toBe("single arm cable pulldown");
  });

  it("strips parentheticals so 'Squat (Your Choice)' is just a squat", () => {
    expect(normaliseExerciseName("Squat (Your Choice)")).toBe("squat");
    expect(normaliseExerciseName("Pull-Up (Wide Grip)")).toBe("pull up");
  });

  it("handles the degree symbol in '45° Hyperextension'", () => {
    expect(normaliseExerciseName("45° Hyperextension")).toBe("45 hyperextension");
  });

  it("normalises flye/flyes to a single spelling", () => {
    expect(normaliseExerciseName("DB Flye")).toBe("dumbbell fly");
    expect(normaliseExerciseName("Dumbbell Flyes")).toBe("dumbbell fly");
  });
});

describe("similarity", () => {
  it("scores an exact match after normalisation as 1", () => {
    expect(similarity("DB Bench Press", "Dumbbell Bench Press")).toBe(1);
  });

  it("scores unrelated movements low", () => {
    expect(similarity("Pec Deck", "Standing Calf Raise")).toBeLessThan(0.3);
  });

  it("is symmetric", () => {
    expect(similarity("Barbell Curl", "Barbell Curls")).toBeCloseTo(similarity("Barbell Curls", "Barbell Curl"), 10);
  });

  it("returns 0 when either side normalises to nothing", () => {
    expect(similarity("", "Barbell Curl")).toBe(0);
    expect(similarity("(   )", "Barbell Curl")).toBe(0);
  });
});

describe("hasConflictingTerms", () => {
  // This is the real failure found against the actual library: these two score 0.85 and are
  // opposite movements. Without the guard the app would confidently show the wrong image.
  it("blocks abduction/adduction", () => {
    expect(hasConflictingTerms("Cable Hip Abduction", "Cable Hip Adduction")).toBe(true);
  });

  it("blocks incline/decline", () => {
    expect(hasConflictingTerms("Incline Dumbbell Press", "Decline Dumbbell Press")).toBe(true);
  });

  it("blocks curl/extension", () => {
    expect(hasConflictingTerms("Cable Wrist Curl", "Cable Wrist Extension")).toBe(true);
    expect(hasConflictingTerms("Lying Leg Curl", "Leg Extension")).toBe(true);
  });

  it("blocks a reverse variant matching its non-reverse namesake", () => {
    expect(hasConflictingTerms("1-Arm Reverse Pec Deck", "Pec Deck")).toBe(true);
    expect(hasConflictingTerms("Lying Reverse DB Flye", "Dumbbell Flyes")).toBe(true);
  });

  it("allows genuinely equivalent names through", () => {
    expect(hasConflictingTerms("DB Bench Press", "Dumbbell Bench Press")).toBe(false);
    expect(hasConflictingTerms("Standing Calf Raise", "Standing Calf Raises")).toBe(false);
  });
});

describe("autoMatch", () => {
  const library = [
    lib("Dumbbell Bench Press"),
    lib("Cable Hip Adduction"),
    lib("Barbell Curl"),
    lib("Zottman Curl"),
    lib("Lying Cable Curl"),
  ];

  it("matches confidently equivalent names", () => {
    const match = autoMatch("DB Bench Press", library);
    expect(match?.library.name).toBe("Dumbbell Bench Press");
    expect(match?.score).toBe(1);
  });

  it("refuses the abduction/adduction near-match rather than showing a wrong image", () => {
    expect(autoMatch("Cable Hip Abduction", library)).toBeNull();
  });

  it.each(["Bayesian Cable Curl", "Kelso Shrug", "Modified Zottman Curl", "Squat (Your Choice)"])(
    "leaves %s for manual mapping rather than guessing",
    (name) => {
      expect(autoMatch(name, library)).toBeNull();
    }
  );

  it("returns null against an empty library (boundary: fetch never ran)", () => {
    expect(autoMatch("Barbell Curl", [])).toBeNull();
  });

  it("holds a high bar deliberately — a wrong image is worse than none", () => {
    expect(AUTO_MATCH_THRESHOLD).toBeGreaterThanOrEqual(0.85);
  });
});

describe("searchLibrary", () => {
  const library = [lib("Barbell Curl"), lib("EZ-Bar Curl"), lib("Standing Calf Raises"), lib("Pec Deck")];

  it("ranks the closest name first", () => {
    expect(searchLibrary("barbell curl", library)[0].library.name).toBe("Barbell Curl");
  });

  it("finds substring matches even when the trigram score is low", () => {
    const results = searchLibrary("calf", library);
    expect(results.some((r) => r.library.name === "Standing Calf Raises")).toBe(true);
  });

  it("returns nothing for an empty query rather than the whole library", () => {
    expect(searchLibrary("", library)).toEqual([]);
  });

  it("respects the result limit", () => {
    expect(searchLibrary("curl", library, 1)).toHaveLength(1);
  });
});
