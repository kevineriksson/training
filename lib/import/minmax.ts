import * as XLSX from "xlsx";
import type { PrismaClient } from "@/lib/generated/prisma/client";

// Excel's 1900 date system (with the historical leap-year bug baked in) — the same math
// LibreOffice/Excel used when it silently mangled "1-2" into the date serial for 2 Jan 2025.
const EXCEL_EPOCH_OFFSET_DAYS = 25569; // days between the 1899-12-30 serial epoch and 1970-01-01

function serialToMonthDay(serial: number): { month: number; day: number } {
  const utcDays = Math.floor(serial - EXCEL_EPOCH_OFFSET_DAYS);
  const date = new Date(utcDays * 86400 * 1000);
  return { month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export interface DecodedRange {
  low: number;
  high: number;
}

const MAX_SANE_REPS = 50;
const DATE_SERIAL_THRESHOLD = 1000; // no legitimate set/rep/rest count ever approaches this

/**
 * Excel silently converted several "N-M" text ranges in this workbook into date serials
 * (e.g. "1-2" -> 2 Jan 2025 -> serial 45659). This reverses that by reading the serial back
 * out as month-day. Any cell whose decoded high exceeds 50 is rejected rather than written —
 * that's the signal something decoded wrong (e.g. a genuine date leaking through).
 */
export function decodeMangledRange(cell: string | number | null | undefined): DecodedRange | null {
  if (cell === null || cell === undefined) return null;

  let result: DecodedRange;

  if (typeof cell === "number") {
    if (cell > DATE_SERIAL_THRESHOLD) {
      const { month, day } = serialToMonthDay(cell);
      result = { low: month, high: day };
    } else {
      result = { low: cell, high: cell };
    }
  } else {
    const trimmed = cell.trim();
    if (trimmed === "N/A") return null;
    const rangeMatch = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      result = { low: Number(rangeMatch[1]), high: Number(rangeMatch[2]) };
    } else if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      result = { low: n, high: n };
    } else {
      throw new Error(`decodeMangledRange: unrecognised range cell ${JSON.stringify(cell)}`);
    }
  }

  if (result.high > MAX_SANE_REPS) {
    throw new Error(
      `decodeMangledRange: decoded range ${result.low}-${result.high} from raw cell ${JSON.stringify(
        cell
      )} exceeds the sane maximum of ${MAX_SANE_REPS} reps — refusing to write it`
    );
  }
  return result;
}

export function parseRestRange(cell: string): { low: number; high: number } {
  const match = cell.trim().match(/^(\d+)\s*-\s*(\d+)\s*min$/i);
  if (!match) {
    throw new Error(`parseRestRange: unrecognised rest cell ${JSON.stringify(cell)}`);
  }
  return { low: Number(match[1]) * 60, high: Number(match[2]) * 60 };
}

export type IntensityTechnique = "NONE" | "MYO_REPS" | "LENGTHENED_PARTIALS" | "DROP_SETS" | "STATIC_HOLD";

/**
 * Fails loudly on an unrecognised label rather than silently coercing to NONE — a mislabelled
 * Block 2 technique changes the set UI (drop-set rows, static-hold countdown, myo-rep cluster),
 * so silently defaulting would just hide the mismatch until the gym floor.
 */
export function normaliseIntensityTechnique(rawLabel: string): IntensityTechnique {
  const label = rawLabel.trim().toLowerCase();
  if (label === "n/a") return "NONE";
  if (label.includes("drop set")) return "DROP_SETS";
  if (label.includes("lengthened partial")) return "LENGTHENED_PARTIALS";
  if (label.includes("myo-rep") || label.includes("myo rep")) return "MYO_REPS";
  if (label.includes("static hold")) return "STATIC_HOLD";
  throw new Error(`normaliseIntensityTechnique: unrecognised intensity technique label ${JSON.stringify(rawLabel)}`);
}

export interface ParsedPrescription {
  orderIndex: number;
  exerciseName: string;
  intensityTechnique: IntensityTechnique;
  warmupSetsLow: number;
  warmupSetsHigh: number;
  workingSets: number;
  repLow: number | null;
  repHigh: number | null;
  rirSet1: number;
  rirSet2: number | null;
  restSecondsLow: number;
  restSecondsHigh: number;
  sub1Name: string | null;
  sub2Name: string | null;
  notes: string | null;
}

export interface ParsedDay {
  dayIndex: number;
  label: string;
  isRestDay: boolean;
  prescriptions: ParsedPrescription[];
}

export interface ParsedWeek {
  weekNumber: number;
  block: number;
  isIntroWeek: boolean;
  isDeloadWeek: boolean;
  days: ParsedDay[];
}

export interface ParsedProgram {
  name: string;
  notes: string;
  weeksTotal: number;
  daysPerWeek: number;
  weeks: ParsedWeek[];
}

type Row = Array<string | number | null>;

const SHEET_NAME = "5x Per Week";
const NOT_APPLICABLE_SUB = "See Notes";

function cellStr(row: Row, col: number): string | null {
  const v = row[col];
  return v === null || v === undefined ? null : String(v);
}

function parsePrescriptionRow(row: Row, orderIndex: number): ParsedPrescription {
  const exerciseName = cellStr(row, 2);
  if (!exerciseName) {
    throw new Error(`parsePrescriptionRow: missing exercise name at order ${orderIndex}`);
  }
  const rawTechnique = cellStr(row, 3) ?? "N/A";
  const warmup = decodeMangledRange(row[4] as string | number | null);
  const workingSets = Number(row[5]);
  const repRange = decodeMangledRange(row[6] as string | number | null);
  const rirSet1Raw = row[11];
  const rirSet2Raw = row[12];
  const restRaw = cellStr(row, 13);
  const sub1Raw = cellStr(row, 14);
  const sub2Raw = cellStr(row, 15);
  const notes = cellStr(row, 16);

  if (!warmup) throw new Error(`parsePrescriptionRow: "${exerciseName}" has no warm-up set range`);
  if (!restRaw) throw new Error(`parsePrescriptionRow: "${exerciseName}" has no rest range`);
  if (Number.isNaN(workingSets)) throw new Error(`parsePrescriptionRow: "${exerciseName}" has a non-numeric working-set count`);

  const rest = parseRestRange(restRaw);
  const isNoSub = (v: string | null) => !v || v === "N/A" || v === NOT_APPLICABLE_SUB;

  return {
    orderIndex,
    exerciseName,
    intensityTechnique: normaliseIntensityTechnique(rawTechnique),
    warmupSetsLow: warmup.low,
    warmupSetsHigh: warmup.high,
    workingSets,
    // null for hold-for-time / optional extras with no rep prescription (e.g. "Dead Hang (optional)")
    repLow: repRange?.low ?? null,
    repHigh: repRange?.high ?? null,
    rirSet1: Number(rirSet1Raw),
    rirSet2: rirSet2Raw === "N/A" || rirSet2Raw === null ? null : Number(rirSet2Raw),
    restSecondsLow: rest.low,
    restSecondsHigh: rest.high,
    sub1Name: isNoSub(sub1Raw) ? null : sub1Raw,
    sub2Name: isNoSub(sub2Raw) ? null : sub2Raw,
    notes,
  };
}

const BLOCK_RE = /^Block (\d+)$/;
const WEEK_RE = /^Week (\d+)$/;

export function parseWorkbook(buffer: Buffer): ParsedProgram {
  const wb = XLSX.read(buffer, { type: "buffer", raw: true });
  const ws = wb.Sheets[SHEET_NAME];
  if (!ws) throw new Error(`parseWorkbook: expected a sheet named "${SHEET_NAME}", found: ${wb.SheetNames.join(", ")}`);

  const rows: Row[] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });

  const title = cellStr(rows[0] ?? [], 1);
  const programNotes = cellStr(rows[2] ?? [], 1);
  const warmupHeading = cellStr(rows[4] ?? [], 6);
  const warmupBody = cellStr(rows[5] ?? [], 6);
  const notes = [title, programNotes, [warmupHeading, warmupBody].filter(Boolean).join("\n\n")]
    .filter(Boolean)
    .join("\n\n---\n\n");

  const weeks: ParsedWeek[] = [];
  let currentBlock = 0;
  let introFlag = false;
  let deloadFlag = false;
  let i = 0;

  while (i < rows.length) {
    const row = rows[i];
    const colB = cellStr(row, 1);
    const colC = cellStr(row, 2);

    if (colB === null) {
      i++;
      continue;
    }

    const blockMatch = colB.match(BLOCK_RE);
    if (blockMatch) {
      currentBlock = Number(blockMatch[1]);
      i++;
      continue;
    }
    if (colB === "Intro Week") {
      introFlag = true;
      i++;
      continue;
    }
    if (colB === "Deload Week") {
      deloadFlag = true;
      i++;
      continue;
    }

    const weekMatch = colB.match(WEEK_RE);
    if (weekMatch && colC === "Exercise") {
      const weekNumber = Number(weekMatch[1]);
      i += 3; // skip this header row + the two sub-header rows (Set1/Set2, Load/Reps)

      const days: ParsedDay[] = [];
      let currentDay: ParsedDay | null = null;
      let orderIndex = 0;

      while (i < rows.length) {
        const r = rows[i];
        const b = cellStr(r, 1);
        const c = cellStr(r, 2);

        if (b !== null && (WEEK_RE.test(b) && c === "Exercise")) break;
        if (b !== null && BLOCK_RE.test(b)) break;
        if (b === "Intro Week" || b === "Deload Week") break;

        if (b !== null) {
          orderIndex = 0;
          currentDay = { dayIndex: days.length + 1, label: b, isRestDay: b === "Rest Day", prescriptions: [] };
          days.push(currentDay);
        }
        if (c !== null && c !== "Exercise") {
          if (!currentDay) throw new Error(`parseWorkbook: exercise row without a preceding day label at sheet row ${i + 1}`);
          currentDay.prescriptions.push(parsePrescriptionRow(r, orderIndex++));
        }
        i++;
      }

      weeks.push({ weekNumber, block: currentBlock, isIntroWeek: introFlag, isDeloadWeek: deloadFlag, days });
      introFlag = false;
      deloadFlag = false;
      continue; // already positioned at the row that broke the inner loop
    }

    i++;
  }

  const daysPerWeek = weeks[0]?.days.length ?? 0;

  return {
    name: title ?? "Min-Max Program",
    notes,
    weeksTotal: weeks.length,
    daysPerWeek,
    weeks,
  };
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface ImportReport {
  weeksFound: number;
  daysFound: number;
  exercisesFound: number;
  uniqueExerciseNames: string[];
  unmatchedForImageMapper: string[];
  skippedRows: { row: number; reason: string }[];
}

/**
 * Idempotent: every call creates a fresh, fully independent Program version. Old versions are
 * never deleted, because logged sets keep a foreign key to the exact Prescription they were
 * performed against — deleting old prescriptions would orphan real training history.
 */
export async function importProgramToDatabase(
  prisma: PrismaClient,
  parsed: ParsedProgram,
  meta: { source: string; startDate: string }
): Promise<ImportReport> {
  const exerciseNames = new Set<string>();
  for (const week of parsed.weeks) {
    for (const day of week.days) {
      for (const p of day.prescriptions) {
        exerciseNames.add(p.exerciseName);
        if (p.sub1Name) exerciseNames.add(p.sub1Name);
        if (p.sub2Name) exerciseNames.add(p.sub2Name);
      }
    }
  }

  const exerciseIdByName = new Map<string, string>();
  for (const name of exerciseNames) {
    const exercise = await prisma.exercise.upsert({
      where: { name },
      create: { name, slug: slugify(name) },
      update: {},
    });
    exerciseIdByName.set(name, exercise.id);
  }

  let daysFound = 0;
  let exercisesFound = 0;

  await prisma.program.create({
    data: {
      name: parsed.name,
      source: meta.source,
      weeksTotal: parsed.weeksTotal,
      daysPerWeek: parsed.daysPerWeek,
      notes: parsed.notes,
      startDate: meta.startDate,
      weeks: {
        create: parsed.weeks.map((week) => {
          daysFound += week.days.length;
          return {
            weekNumber: week.weekNumber,
            block: week.block,
            isIntroWeek: week.isIntroWeek,
            isDeloadWeek: week.isDeloadWeek,
            days: {
              create: week.days.map((day) => {
                exercisesFound += day.prescriptions.length;
                return {
                  dayIndex: day.dayIndex,
                  label: day.label,
                  isRestDay: day.isRestDay,
                  prescriptions: {
                    create: day.prescriptions.map((p) => ({
                      orderIndex: p.orderIndex,
                      exercise: { connect: { id: exerciseIdByName.get(p.exerciseName)! } },
                      warmupSetsLow: p.warmupSetsLow,
                      warmupSetsHigh: p.warmupSetsHigh,
                      workingSets: p.workingSets,
                      repLow: p.repLow,
                      repHigh: p.repHigh,
                      rirSet1: p.rirSet1,
                      rirSet2: p.rirSet2,
                      restSecondsLow: p.restSecondsLow,
                      restSecondsHigh: p.restSecondsHigh,
                      intensityTechnique: p.intensityTechnique,
                      sub1Exercise: p.sub1Name ? { connect: { id: exerciseIdByName.get(p.sub1Name) } } : undefined,
                      sub2Exercise: p.sub2Name ? { connect: { id: exerciseIdByName.get(p.sub2Name) } } : undefined,
                      notes: p.notes,
                    })),
                  },
                };
              }),
            },
          };
        }),
      },
    },
  });

  return {
    weeksFound: parsed.weeksTotal,
    daysFound,
    exercisesFound,
    uniqueExerciseNames: [...exerciseNames].sort(),
    unmatchedForImageMapper: [...exerciseNames].sort(), // no image matcher yet (Phase 3)
    skippedRows: [],
  };
}
