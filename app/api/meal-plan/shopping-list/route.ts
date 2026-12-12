import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildShoppingList } from "@/lib/meal-plan";

/** Rebuilds the list from the current plan, preserving which items were already ticked off. */
export async function POST(request: Request) {
  const body = (await request.json()) as { weekStartDate: string };
  if (!body.weekStartDate) return NextResponse.json({ error: "Expected { weekStartDate }." }, { status: 400 });

  const plan = await prisma.mealPlan.findUnique({ where: { weekStartDate: body.weekStartDate } });
  if (!plan) return NextResponse.json({ items: [] });

  const existing = await prisma.shoppingListItem.findMany({ where: { mealPlanId: plan.id } });
  const checkedByFood = new Map(existing.map((item) => [item.foodId, item.isChecked]));

  const aggregated = await buildShoppingList(body.weekStartDate);

  await prisma.shoppingListItem.deleteMany({ where: { mealPlanId: plan.id } });
  await prisma.shoppingListItem.createMany({
    data: aggregated.map((entry) => ({
      mealPlanId: plan.id,
      foodId: entry.foodId,
      totalGrams: entry.grams,
      aisle: entry.aisle,
      isChecked: checkedByFood.get(entry.foodId) ?? false,
    })),
  });

  const items = await prisma.shoppingListItem.findMany({
    where: { mealPlanId: plan.id },
    include: { food: true },
    orderBy: [{ aisle: "asc" }],
  });

  return NextResponse.json({
    items: items.map((i) => ({
      id: i.id,
      name: i.food.name,
      totalGrams: i.totalGrams,
      aisle: i.aisle,
      isChecked: i.isChecked,
    })),
  });
}

export async function PATCH(request: Request) {
  const body = (await request.json()) as { id: string; isChecked: boolean };
  if (!body.id) return NextResponse.json({ error: "Expected { id, isChecked }." }, { status: 400 });
  const item = await prisma.shoppingListItem.update({
    where: { id: body.id },
    data: { isChecked: body.isChecked },
  });
  return NextResponse.json({ item });
}
