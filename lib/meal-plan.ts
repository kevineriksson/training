import { addDays, format, parseISO, startOfWeek } from "date-fns";
import { prisma } from "@/lib/prisma";
import { cycledTarget, macrosFor, plannedVsActual, resolveTargetForDate, sumMacros, type Macros } from "@/lib/nutrition";
import { diaryForDate, dayTypeFor } from "@/lib/nutrition-day";

/** Weeks start Monday throughout the app. */
export function weekStartFor(date: string): string {
  return format(startOfWeek(parseISO(date), { weekStartsOn: 1 }), "yyyy-MM-dd");
}

export interface PlannedMealRow {
  id: string;
  dayOfWeek: number; // 1 = Monday
  slot: string;
  foodId: string | null;
  recipeId: string | null;
  grams: number | null;
  servings: number | null;
  label: string;
  macros: Macros;
}

export interface PlannedDay {
  dayOfWeek: number;
  date: string;
  dayType: "training" | "rest";
  meals: PlannedMealRow[];
  planned: Macros;
  target: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
}

export async function getMealPlan(weekStartDate: string) {
  const plan = await prisma.mealPlan.findUnique({
    where: { weekStartDate },
    include: {
      plannedMeals: {
        include: { food: true, recipe: { include: { items: { include: { food: true } } } } },
        orderBy: [{ dayOfWeek: "asc" }, { slot: "asc" }],
      },
    },
  });

  const periods = await prisma.targetPeriod.findMany({ orderBy: { effectiveFrom: "asc" } });

  const days: PlannedDay[] = [];
  for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek++) {
    const date = format(addDays(parseISO(weekStartDate), dayOfWeek - 1), "yyyy-MM-dd");
    const dayType = await dayTypeFor(date);
    const flat = resolveTargetForDate(date, periods);
    const target = flat ? cycledTarget(flat, dayType) : null;

    const meals: PlannedMealRow[] = (plan?.plannedMeals ?? [])
      .filter((m) => m.dayOfWeek === dayOfWeek)
      .map((m) => {
        if (m.food) {
          const grams = m.grams ?? 0;
          return {
            id: m.id,
            dayOfWeek: m.dayOfWeek,
            slot: m.slot,
            foodId: m.foodId,
            recipeId: null,
            grams,
            servings: null,
            label: `${m.food.name} · ${Math.round(grams)}g`,
            macros: macrosFor(m.food, grams),
          };
        }
        const servings = m.servings ?? 1;
        const perRecipe = m.recipe ? sumMacros(m.recipe.items.map((i) => macrosFor(i.food, i.grams))) : null;
        const divisor = m.recipe?.servings ?? 1;
        const scale = servings / divisor;
        return {
          id: m.id,
          dayOfWeek: m.dayOfWeek,
          slot: m.slot,
          foodId: null,
          recipeId: m.recipeId,
          grams: null,
          servings,
          label: m.recipe ? `${m.recipe.name} · ${servings} serving${servings === 1 ? "" : "s"}` : "Unknown",
          macros: perRecipe
            ? {
                kcal: perRecipe.kcal * scale,
                proteinG: perRecipe.proteinG * scale,
                carbsG: perRecipe.carbsG * scale,
                fatG: perRecipe.fatG * scale,
                fiberG: perRecipe.fiberG * scale,
              }
            : { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 },
        };
      });

    days.push({ dayOfWeek, date, dayType, meals, planned: sumMacros(meals.map((m) => m.macros)), target });
  }

  return { plan, days };
}

/** Per-day planned-vs-actual diff. A plan with no comparison is decoration (§10.1). */
export async function getPlannedVsActual(weekStartDate: string) {
  const { days } = await getMealPlan(weekStartDate);
  return Promise.all(
    days.map(async (day) => {
      const actualDiary = await diaryForDate(day.date);
      return {
        date: day.date,
        dayOfWeek: day.dayOfWeek,
        dayType: day.dayType,
        hasPlan: day.meals.length > 0,
        hasActual: actualDiary.entries.length > 0,
        diff: plannedVsActual(day.planned, actualDiary.totals),
      };
    })
  );
}

/** Rough aisle grouping so the list is walkable rather than alphabetical. */
const AISLE_RULES: { pattern: RegExp; aisle: string }[] = [
  { pattern: /chicken|beef|pork|turkey|mince|salmon|tuna|fish|egg/i, aisle: "Meat & fish" },
  { pattern: /milk|yoghurt|yogurt|cheese|quark|skyr|butter|cream/i, aisle: "Dairy" },
  { pattern: /rice|oat|pasta|bread|flour|potato|noodle|tortilla|cereal/i, aisle: "Grains & starch" },
  { pattern: /apple|banana|berry|berries|orange|broccoli|spinach|carrot|tomato|onion|pepper|salad|veg|fruit/i, aisle: "Produce" },
  { pattern: /oil|nut|almond|peanut|seed|avocado/i, aisle: "Fats & nuts" },
  { pattern: /whey|protein|creatine|supplement|bar/i, aisle: "Supplements" },
];

export function aisleFor(foodName: string): string {
  return AISLE_RULES.find((rule) => rule.pattern.test(foodName))?.aisle ?? "Other";
}

/** Aggregates the planned week into total grams per food, so one shop covers the whole week. */
export async function buildShoppingList(weekStartDate: string) {
  const plan = await prisma.mealPlan.findUnique({
    where: { weekStartDate },
    include: {
      plannedMeals: {
        include: { food: true, recipe: { include: { items: { include: { food: true } } } } },
      },
    },
  });
  if (!plan) return [];

  const totals = new Map<string, { foodId: string; name: string; grams: number }>();

  function add(foodId: string, name: string, grams: number) {
    const existing = totals.get(foodId);
    if (existing) existing.grams += grams;
    else totals.set(foodId, { foodId, name, grams });
  }

  for (const meal of plan.plannedMeals) {
    if (meal.food && meal.grams) {
      add(meal.food.id, meal.food.name, meal.grams);
    } else if (meal.recipe) {
      const scale = (meal.servings ?? 1) / (meal.recipe.servings || 1);
      for (const item of meal.recipe.items) {
        add(item.food.id, item.food.name, item.grams * scale);
      }
    }
  }

  return [...totals.values()]
    .map((entry) => ({ ...entry, aisle: aisleFor(entry.name) }))
    .sort((a, b) => a.aisle.localeCompare(b.aisle) || a.name.localeCompare(b.name));
}
