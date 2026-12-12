import { differenceInCalendarDays, parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";
import {
  cycledTarget,
  macrosFor,
  resolveTargetForDate,
  sumMacros,
  type DayType,
  type Macros,
  type TargetPeriodLike,
} from "@/lib/nutrition";
import { bmrKatchMcArdle, bmrMifflinMale, leanMassKg, tdeeStatic, targetKcal, proteinG, fatG, carbsG } from "@/lib/formulas";

export const PROFILE = { heightCm: 186, age: 24, bodyFatPct: 20, activityMultiplier: 1.6, fallbackWeightKg: 82 };

export interface ProgramDayInfo {
  /** False when no program is imported, or the date falls outside the programme's 12 weeks. */
  inProgram: boolean;
  isRestDay: boolean;
}

/** Locates a date within the imported programme. Dates outside it are genuinely unscheduled —
 * callers must not treat them as lifting days, or a pre-start week counts seven planned
 * sessions against a five-day split. */
export async function programDayInfoFor(date: string): Promise<ProgramDayInfo> {
  const program = await prisma.program.findFirst({ orderBy: { importedAt: "desc" } });
  if (!program) return { inProgram: false, isRestDay: false };

  const diffDays = differenceInCalendarDays(parseISO(date), parseISO(program.startDate));
  if (diffDays < 0) return { inProgram: false, isRestDay: false };

  const weekNumber = Math.floor(diffDays / 7) + 1;
  const dayIndex = (diffDays % 7) + 1;
  if (weekNumber > program.weeksTotal) return { inProgram: false, isRestDay: false };

  const day = await prisma.programDay.findFirst({
    where: { dayIndex, programWeek: { programId: program.id, weekNumber } },
    select: { isRestDay: true },
  });
  if (!day) return { inProgram: false, isRestDay: false };
  return { inProgram: true, isRestDay: day.isRestDay };
}

/** Training vs rest for calorie cycling. Outside the programme there's no split to follow, so
 * the flat training-day target is the safe default — it never under-feeds a real training day. */
export async function dayTypeFor(date: string): Promise<DayType> {
  const info = await programDayInfoFor(date);
  if (!info.inProgram) return "training";
  return info.isRestDay ? "rest" : "training";
}

export interface DayTargets {
  flat: TargetPeriodLike | null;
  effective: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  dayType: DayType;
  cyclingApplied: boolean;
}

export async function targetsForDate(date: string, cyclingEnabled = true): Promise<DayTargets> {
  const [periods, dayType] = await Promise.all([
    prisma.targetPeriod.findMany({ orderBy: { effectiveFrom: "asc" } }),
    dayTypeFor(date),
  ]);

  const flat = resolveTargetForDate(date, periods);
  if (!flat) return { flat: null, effective: null, dayType, cyclingApplied: false };

  const effective = cyclingEnabled
    ? cycledTarget(flat, dayType)
    : { kcal: flat.kcal, proteinG: flat.proteinG, carbsG: flat.carbsG, fatG: flat.fatG };

  return { flat, effective, dayType, cyclingApplied: cyclingEnabled };
}

export interface DiaryEntryWithMacros {
  id: string;
  slot: string;
  grams: number;
  foodId: string | null;
  foodName: string;
  macros: Macros;
  isEstimate: boolean;
}

export async function diaryForDate(
  date: string
): Promise<{ entries: DiaryEntryWithMacros[]; totals: Macros; hasEstimate: boolean }> {
  const rows = await prisma.diaryEntry.findMany({
    where: { date },
    include: { food: true, recipe: { include: { items: { include: { food: true } } } } },
  });

  const entries: DiaryEntryWithMacros[] = rows.map((row) => {
    // Ad-hoc entry: the macros are the entry, there's no food to scale.
    if (row.kcal !== null && !row.food && !row.recipe) {
      return {
        id: row.id,
        slot: row.slot,
        grams: 0,
        foodId: null,
        foodName: row.label?.trim() || "Quick macros",
        macros: {
          kcal: row.kcal,
          proteinG: row.proteinG ?? 0,
          carbsG: row.carbsG ?? 0,
          fatG: row.fatG ?? 0,
          fiberG: 0,
        },
        isEstimate: row.isEstimate,
      };
    }

    if (row.food) {
      const grams = row.grams ?? 0;
      return {
        id: row.id,
        slot: row.slot,
        grams,
        foodId: row.foodId,
        foodName: row.food.name,
        macros: macrosFor(row.food, grams),
        isEstimate: row.isEstimate,
      };
    }

    // A recipe entry is the sum of its items, scaled by servings eaten.
    const servings = row.servings ?? 1;
    const perServing = row.recipe
      ? sumMacros(row.recipe.items.map((item) => macrosFor(item.food, item.grams)))
      : { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 };
    const divisor = row.recipe?.servings ?? 1;
    const scale = servings / divisor;

    return {
      id: row.id,
      slot: row.slot,
      grams: 0,
      foodId: null,
      foodName: row.recipe ? `${row.recipe.name} (${servings} serving${servings === 1 ? "" : "s"})` : "Unknown",
      macros: {
        kcal: perServing.kcal * scale,
        proteinG: perServing.proteinG * scale,
        carbsG: perServing.carbsG * scale,
        fatG: perServing.fatG * scale,
        fiberG: perServing.fiberG * scale,
      },
      isEstimate: row.isEstimate,
    };
  });

  return {
    entries,
    totals: sumMacros(entries.map((e) => e.macros)),
    hasEstimate: entries.some((e) => e.isEstimate),
  };
}

/** Derives a sensible first target from the profile and the latest weigh-in, per §7.1-§7.3.
 * This is the "starting guess with a ±300 kcal error bar" — adaptive TDEE replaces it from day 14. */
export async function deriveStartingTarget(): Promise<{
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  note: string;
}> {
  const latest = await prisma.weighIn.findFirst({ orderBy: { date: "desc" } });
  const weightKg = latest?.weightKg ?? PROFILE.fallbackWeightKg;
  const bodyFatPct = latest?.bodyFatPct ?? PROFILE.bodyFatPct;

  // Prefer Katch-McArdle once a body-fat estimate exists — it accounts for lean mass.
  const bmr = bodyFatPct
    ? bmrKatchMcArdle(leanMassKg(weightKg, bodyFatPct))
    : bmrMifflinMale(weightKg, PROFILE.heightCm, PROFILE.age);

  const tdee = tdeeStatic(bmr, PROFILE.activityMultiplier);
  const kcal = Math.round(targetKcal(tdee) / 10) * 10;
  const protein = Math.round(proteinG(weightKg));
  const fat = Math.round(fatG(weightKg));
  const carbs = Math.round(carbsG(kcal, protein, fat));

  return {
    kcal,
    proteinG: protein,
    carbsG: carbs,
    fatG: fat,
    note: `Derived from ${weightKg.toFixed(1)}kg at ${bodyFatPct}% BF (static TDEE ~${Math.round(tdee)} kcal, 17% deficit). Starting guess — adaptive TDEE takes over from day 14.`,
  };
}
