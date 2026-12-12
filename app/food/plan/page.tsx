import { format, subWeeks, parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";
import { getMealPlan, getPlannedVsActual, weekStartFor } from "@/lib/meal-plan";
import { WeekPlanner } from "@/components/week-planner";

export const dynamic = "force-dynamic";

export default async function PlanPage({ searchParams }: PageProps<"/food/plan">) {
  const params = await searchParams;
  const weekParam = typeof params.week === "string" ? params.week : null;
  const weekStartDate = weekParam ?? weekStartFor(format(new Date(), "yyyy-MM-dd"));

  const [{ days }, diff, foods, shoppingItems] = await Promise.all([
    getMealPlan(weekStartDate),
    getPlannedVsActual(weekStartDate),
    prisma.food.findMany({ orderBy: [{ isFavourite: "desc" }, { name: "asc" }], take: 100 }),
    prisma.shoppingListItem.findMany({
      where: { mealPlan: { weekStartDate } },
      include: { food: true },
      orderBy: [{ aisle: "asc" }],
    }),
  ]);

  return (
    <WeekPlanner
      weekStartDate={weekStartDate}
      previousWeekStart={format(subWeeks(parseISO(weekStartDate), 1), "yyyy-MM-dd")}
      days={days.map((d) => ({
        dayOfWeek: d.dayOfWeek,
        date: d.date,
        dayType: d.dayType,
        target: d.target,
        planned: d.planned,
        meals: d.meals.map((m) => ({ id: m.id, slot: m.slot, label: m.label, kcal: m.macros.kcal, proteinG: m.macros.proteinG })),
      }))}
      diff={diff.map((d) => ({
        date: d.date,
        hasPlan: d.hasPlan,
        hasActual: d.hasActual,
        plannedKcal: d.diff.planned.kcal,
        actualKcal: d.diff.actual.kcal,
        plannedProteinG: d.diff.planned.proteinG,
        actualProteinG: d.diff.actual.proteinG,
        compliancePct: d.diff.compliancePct,
      }))}
      foods={foods.map((f) => ({
        id: f.id,
        name: f.name,
        servingGrams: f.servingGrams,
        servingLabel: f.servingLabel,
        kcalPer100g: f.kcalPer100g,
        proteinPer100g: f.proteinPer100g,
        carbsPer100g: f.carbsPer100g,
        fatPer100g: f.fatPer100g,
        isFavourite: f.isFavourite,
      }))}
      shoppingItems={shoppingItems.map((i) => ({
        id: i.id,
        name: i.food.name,
        totalGrams: i.totalGrams,
        aisle: i.aisle,
        isChecked: i.isChecked,
      }))}
    />
  );
}
