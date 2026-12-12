import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { decodeMangledRange, normaliseIntensityTechnique, parseRestRange, parseWorkbook } from "./minmax";

describe("decodeMangledRange", () => {
  // These are the exact serials Excel produced when it mangled "N-M" text ranges into dates
  // (build spec §4) — verified against the real Min-Max_Program_5x.xlsx.
  it.each([
    [45659, { low: 1, high: 2 }],
    [45691, { low: 2, high: 3 }],
    [45692, { low: 2, high: 4 }],
    [45816, { low: 6, high: 8 }],
    [45879, { low: 8, high: 10 }],
  ])("decodes mangled serial %i as %o", (serial, expected) => {
    expect(decodeMangledRange(serial)).toEqual(expected);
  });

  it.each([
    ["0-1", { low: 0, high: 1 }],
    ["1", { low: 1, high: 1 }],
    ["2", { low: 2, high: 2 }],
  ])("passes through un-mangled cell %s", (cell, expected) => {
    expect(decodeMangledRange(cell)).toEqual(expected);
  });

  it("treats a plain small number as a single-value range (not a date)", () => {
    expect(decodeMangledRange(2)).toEqual({ low: 2, high: 2 });
  });

  it("N/A means no range applies", () => {
    expect(decodeMangledRange("N/A")).toBeNull();
  });

  it("null/undefined means no range applies", () => {
    expect(decodeMangledRange(null)).toBeNull();
    expect(decodeMangledRange(undefined)).toBeNull();
  });

  it("rejects any decoded range whose high exceeds 50 reps rather than writing it", () => {
    // a genuine date leaking through would decode to something like month=12 day=31 — still
    // fine — but a raw string like "60-70" must be rejected outright
    expect(() => decodeMangledRange("60-70")).toThrow(/exceeds the sane maximum/);
  });

  it("throws loudly on an unparseable cell instead of guessing", () => {
    expect(() => decodeMangledRange("banana")).toThrow(/unrecognised range cell/);
  });
});

describe("parseRestRange", () => {
  it("parses minute ranges into seconds", () => {
    expect(parseRestRange("3-5 min")).toEqual({ low: 180, high: 300 });
    expect(parseRestRange("1-2 min")).toEqual({ low: 60, high: 120 });
  });

  it("throws on an unrecognised rest cell", () => {
    expect(() => parseRestRange("a while")).toThrow(/unrecognised rest cell/);
  });
});

describe("normaliseIntensityTechnique", () => {
  it("maps N/A to NONE", () => {
    expect(normaliseIntensityTechnique("N/A")).toBe("NONE");
  });

  // exact labels found in the real workbook (build spec §4 enum + column D scan)
  it.each([
    ["Two Drop Sets (~25% per)", "DROP_SETS"],
    ["Lengthened Partials (Extend Set)", "LENGTHENED_PARTIALS"],
    ["Myo-reps", "MYO_REPS"],
    ["Weighted Static Hold (30 sec)", "STATIC_HOLD"],
  ])("maps %s to %s", (label, expected) => {
    expect(normaliseIntensityTechnique(label)).toBe(expected);
  });

  it("fails the import on an unrecognised label rather than silently coercing to NONE", () => {
    expect(() => normaliseIntensityTechnique("Some New Technique")).toThrow(/unrecognised intensity technique/);
  });
});

describe("parseWorkbook against the real Min-Max_Program_5x.xlsx", () => {
  const xlsxPath = path.join(__dirname, "../../Min-Max_Program_5x.xlsx");
  const hasRealFile = fs.existsSync(xlsxPath);
  const maybeIt = hasRealFile ? it : it.skip;

  maybeIt("finds 12 weeks with the documented block/intro/deload structure", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    expect(parsed.weeksTotal).toBe(12);
    expect(parsed.weeks.map((w) => w.weekNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(parsed.weeks.filter((w) => w.block === 1).map((w) => w.weekNumber)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(parsed.weeks.filter((w) => w.block === 2).map((w) => w.weekNumber)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(parsed.weeks.find((w) => w.weekNumber === 1)!.isIntroWeek).toBe(true);
    expect(parsed.weeks.find((w) => w.weekNumber === 7)!.isDeloadWeek).toBe(true);
    expect(parsed.weeks.filter((w) => w.isIntroWeek)).toHaveLength(1);
    expect(parsed.weeks.filter((w) => w.isDeloadWeek)).toHaveLength(1);
  });

  maybeIt("finds the documented 7-day structure with 5 lifting days and 2 rest days", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    const week1 = parsed.weeks.find((w) => w.weekNumber === 1)!;
    expect(week1.days.map((d) => d.label)).toEqual([
      "Upper 1",
      "Lower 1",
      "Rest Day",
      "Upper 2",
      "Lower 2",
      "Arms/Delts",
      "Rest Day",
    ]);
    expect(week1.days.filter((d) => d.isRestDay)).toHaveLength(2);
  });

  maybeIt("Block 1 leaves last-set intensity technique as NONE ('N/A' in the sheet)", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    const week1 = parsed.weeks.find((w) => w.weekNumber === 1)!;
    const allTechniques = week1.days.flatMap((d) => d.prescriptions.map((p) => p.intensityTechnique));
    expect(allTechniques.every((t) => t === "NONE")).toBe(true);
  });

  maybeIt("Block 2 introduces last-set intensity techniques", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    const week8 = parsed.weeks.find((w) => w.weekNumber === 8)!;
    const allTechniques = week8.days.flatMap((d) => d.prescriptions.map((p) => p.intensityTechnique));
    expect(allTechniques.some((t) => t !== "NONE")).toBe(true);
  });

  maybeIt("correctly decodes the first prescription of week 1 (Barbell Incline Press)", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    const week1Day1 = parsed.weeks.find((w) => w.weekNumber === 1)!.days[0];
    const inclinePress = week1Day1.prescriptions[0];
    expect(inclinePress.exerciseName).toBe("Barbell Incline Press");
    expect(inclinePress.warmupSetsLow).toBe(2);
    expect(inclinePress.warmupSetsHigh).toBe(4);
    expect(inclinePress.workingSets).toBe(2);
    expect(inclinePress.repLow).toBe(6);
    expect(inclinePress.repHigh).toBe(8);
    expect(inclinePress.rirSet1).toBe(2);
    expect(inclinePress.rirSet2).toBe(1);
    expect(inclinePress.restSecondsLow).toBe(180);
    expect(inclinePress.restSecondsHigh).toBe(300);
    expect(inclinePress.sub1Name).toBe("Smith Machine Incline Press");
    expect(inclinePress.sub2Name).toBe("DB Incline Press");
  });

  maybeIt("'Dead Hang (optional)' has no rep prescription (real workbook edge case: rep range is literal N/A)", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    const week1LastDay = parsed.weeks.find((w) => w.weekNumber === 1)!.days.find((d) => d.label === "Arms/Delts")!;
    const deadHang = week1LastDay.prescriptions.find((p) => p.exerciseName === "Dead Hang (optional)")!;
    expect(deadHang).toBeDefined();
    expect(deadHang.repLow).toBeNull();
    expect(deadHang.repHigh).toBeNull();
    expect(deadHang.sub1Name).toBeNull();
    expect(deadHang.sub2Name).toBeNull();
  });

  maybeIt("resolves 'See Notes' substitutions to null rather than a fake exercise", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    const week1Lower1 = parsed.weeks.find((w) => w.weekNumber === 1)!.days.find((d) => d.label === "Lower 1")!;
    const squat = week1Lower1.prescriptions.find((p) => p.exerciseName === "Squat (Your Choice)")!;
    expect(squat.sub1Name).toBeNull();
    expect(squat.sub2Name).toBeNull();
  });

  maybeIt("captures the program notes and warm-up protocol as free text", () => {
    const parsed = parseWorkbook(fs.readFileSync(xlsxPath));
    expect(parsed.notes).toContain("Min-Max Program");
    expect(parsed.notes.toLowerCase()).toContain("reps in reserve");
    expect(parsed.notes.toLowerCase()).toContain("warm-up");
  });
});
