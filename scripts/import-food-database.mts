/**
 * Imports a food-composition spreadsheet (the Estonian national database export) into the
 * Food table.
 *
 * Values are per 100g, which is exactly how Food stores them, so no conversion is needed.
 * Idempotent: foods already present by name are skipped, so re-running tops up rather than
 * duplicating.
 *
 *   npm run import:foods -- [path-to-xlsx]
 */
import fs from "fs";
import path from "path";
import * as XLSX from "xlsx";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { resolveDatabaseUrl } from "@/lib/database-url";

const connectionString = resolveDatabaseUrl();
if (!connectionString) throw new Error("No database connection string. Set DATABASE_URL or connect Supabase.");
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

const DEFAULT_FILE = "export_foods.xlsx";
const CHUNK_SIZE = 500;

// Pure fat is 884 kcal/100g; anything above this is a unit error, not a food.
const MAX_KCAL_PER_100G = 1000;
const MAX_GRAMS_PER_100G = 100;

const NUTRIENT_HEADERS = {
  kcal: "Energy, kcal",
  carbs: "Carbohydrates, total, g",
  fat: "Fats, g",
  fibre: "Dietary fibre, g",
  protein: "Proteins, g",
} as const;

const CYRILLIC = /[Ѐ-ӿ]/;

function columnIndexByHeader(header: unknown[], label: string): number {
  const index = header.findIndex((h) => typeof h === "string" && h.trim() === label);
  if (index === -1) throw new Error(`Column "${label}" not found in the spreadsheet header.`);
  return index;
}

/**
 * The export's header labels for the name columns are swapped — the column labelled
 * "Toidu nimi (RUS)" actually holds English and vice versa. Detecting by content rather than
 * trusting the header is what keeps this from importing 4,600 Russian names.
 */
function findEnglishNameColumn(rows: unknown[][], candidates: number[]): number {
  let best = { index: candidates[0], asciiRatio: -1 };
  for (const index of candidates) {
    const values = rows
      .slice(0, 300)
      .map((r) => r[index])
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    if (values.length === 0) continue;
    const asciiRatio = values.filter((v) => !CYRILLIC.test(v)).length / values.length;
    if (asciiRatio > best.asciiRatio) best = { index, asciiRatio };
  }
  return best.index;
}

function sane(value: unknown, max: number): number | null {
  if (typeof value !== "number" || Number.isNaN(value)) return null;
  if (value < 0 || value > max) return null;
  return value;
}

async function main() {
  const fileArg = process.argv[2] ?? DEFAULT_FILE;
  const filePath = path.isAbsolute(fileArg) ? fileArg : path.join(process.cwd(), fileArg);

  if (!fs.existsSync(filePath)) {
    console.error(`No spreadsheet at ${filePath}.`);
    process.exitCode = 1;
    return;
  }

  const workbook = XLSX.read(fs.readFileSync(filePath), { type: "buffer", raw: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });

  const header = rows[0] ?? [];
  const body = rows.slice(1);

  const estonianNameCol = columnIndexByHeader(header, "Toidu nimi (EST)");
  const englishNameCol = findEnglishNameColumn(body, [
    columnIndexByHeader(header, "Toidu nimi (RUS)"),
    columnIndexByHeader(header, "Toidu nimi (ENG)"),
  ]);
  const cols = {
    kcal: columnIndexByHeader(header, NUTRIENT_HEADERS.kcal),
    carbs: columnIndexByHeader(header, NUTRIENT_HEADERS.carbs),
    fat: columnIndexByHeader(header, NUTRIENT_HEADERS.fat),
    fibre: columnIndexByHeader(header, NUTRIENT_HEADERS.fibre),
    protein: columnIndexByHeader(header, NUTRIENT_HEADERS.protein),
  };

  console.log(`Reading ${path.basename(filePath)} — ${body.length} rows.`);
  console.log(`Using column ${englishNameCol} for English names (header labels in this export are swapped).`);

  const existing = new Set((await prisma.food.findMany({ select: { name: true } })).map((f) => f.name));
  const seenInFile = new Set<string>();

  const candidates: {
    name: string;
    kcalPer100g: number;
    proteinPer100g: number;
    carbsPer100g: number;
    fatPer100g: number;
    fiberPer100g: number | null;
  }[] = [];

  let skippedNoName = 0;
  let skippedBadNumbers = 0;
  let skippedDuplicate = 0;

  for (const row of body) {
    const english = typeof row[englishNameCol] === "string" ? (row[englishNameCol] as string).trim() : "";
    const estonian = typeof row[estonianNameCol] === "string" ? (row[estonianNameCol] as string).trim() : "";
    const name = english || estonian;
    if (!name) {
      skippedNoName++;
      continue;
    }

    const kcal = sane(row[cols.kcal], MAX_KCAL_PER_100G);
    const protein = sane(row[cols.protein], MAX_GRAMS_PER_100G);
    const carbs = sane(row[cols.carbs], MAX_GRAMS_PER_100G);
    const fat = sane(row[cols.fat], MAX_GRAMS_PER_100G);
    if (kcal === null || protein === null || carbs === null || fat === null) {
      skippedBadNumbers++;
      continue;
    }

    if (existing.has(name) || seenInFile.has(name)) {
      skippedDuplicate++;
      continue;
    }
    seenInFile.add(name);

    candidates.push({
      name,
      kcalPer100g: kcal,
      proteinPer100g: protein,
      carbsPer100g: carbs,
      fatPer100g: fat,
      fiberPer100g: sane(row[cols.fibre], MAX_GRAMS_PER_100G),
      // servingGrams stays null: this database is per 100g and inventing a portion would put a
      // number in the logger that nobody measured.
    });
  }

  for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
    await prisma.food.createMany({ data: candidates.slice(i, i + CHUNK_SIZE) });
    process.stdout.write(`\rImported ${Math.min(i + CHUNK_SIZE, candidates.length)}/${candidates.length}…`);
  }
  process.stdout.write("\n");

  const total = await prisma.food.count();
  console.log(`Imported ${candidates.length} foods.`);
  console.log(
    `Skipped: ${skippedDuplicate} already present or duplicated in file, ${skippedNoName} without a name, ${skippedBadNumbers} with unusable numbers.`
  );
  console.log(`Food library now holds ${total} foods.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
