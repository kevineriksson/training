import { NextResponse } from "next/server";
import { addDays, format, parseISO } from "date-fns";
import { prisma } from "@/lib/prisma";
import { weekStartFor } from "@/lib/meal-plan";

const SLOTS = ["breakfast", "lunch", "dinner", "snack1", "snack2", "preWorkout", "postWorkout"] as const;

interface PostBody {
  weekStartDate: string;
  dayOfWeek: number;
  slot: (typeof SLOTS)[number];
  foodId?: string;
  recipeId?: string;
  grams?: number;
  servings?: number;
}

export async function POST(request: Request) {
  const body = (await request.json()) as PostBody;

  if (!body.weekStartDate || !body.dayOfWeek || !body.slot) {
    return NextResponse.json({ error: "Expected { weekStartDate, dayOfWeek, slot }." }, { status: 400 });
  }
  if (body.dayOfWeek < 1 || body.dayOfWeek > 7) {
    return NextResponse.json({ error: "dayOfWeek must be 1-7 (Monday first)." }, { status: 400 });
  }
  if (!SLOTS.includes(body.slot)) {
    return NextResponse.json({ error: `Unknown slot ${body.slot}.` }, { status: 400 });
  }
  if (!body.foodId && !body.recipeId) {
    return NextResponse.json({ error: "A planned meal needs a foodId or recipeId." }, { status: 400 });
  }

  const plan = await prisma.mealPlan.upsert({
    where: { weekStartDate: body.weekStartDate },
    create: { weekStartDate: body.weekStartDate },
    update: {},
  });

  const meal = await prisma.plannedMeal.create({
    data: {
      mealPlanId: plan.id,
      dayOfWeek: body.dayOfWeek,
      slot: body.slot,
      foodId: body.foodId ?? null,
      recipeId: body.recipeId ?? null,
      grams: body.grams ?? null,
      servings: body.servings ?? (body.recipeId ? 1 : null),
    },
  });

  return NextResponse.json({ meal });
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Expected ?id=" }, { status: 400 });
  await prisma.plannedMeal.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}

interface DuplicateBody {
  fromWeekStart: string;
  toWeekStart: string;
}

/** "Duplicate last week" — most weeks rhyme, and retyping 30 meals is how planning dies. */
export async function PUT(request: Request) {
  const body = (await request.json()) as DuplicateBody;
  if (!body.fromWeekStart || !body.toWeekStart) {
    return NextResponse.json({ error: "Expected { fromWeekStart, toWeekStart }." }, { status: 400 });
  }

  const source = await prisma.mealPlan.findUnique({
    where: { weekStartDate: body.fromWeekStart },
    include: { plannedMeals: true },
  });
  if (!source || source.plannedMeals.length === 0) {
    return NextResponse.json({ copied: 0, message: "That week has no planned meals to copy." });
  }

  const target = await prisma.mealPlan.upsert({
    where: { weekStartDate: body.toWeekStart },
    create: { weekStartDate: body.toWeekStart },
    update: {},
  });

  await prisma.plannedMeal.createMany({
    data: source.plannedMeals.map((m) => ({
      mealPlanId: target.id,
      dayOfWeek: m.dayOfWeek,
      slot: m.slot,
      foodId: m.foodId,
      recipeId: m.recipeId,
      grams: m.grams,
      servings: m.servings,
    })),
  });

  return NextResponse.json({ copied: source.plannedMeals.length });
}

/** Pushes a planned day into the diary as actually-eaten, tagged with its source. */
export async function PATCH(request: Request) {
  const body = (await request.json()) as { date: string };
  if (!body.date) return NextResponse.json({ error: "Expected { date }." }, { status: 400 });

  const weekStartDate = weekStartFor(body.date);
  const plan = await prisma.mealPlan.findUnique({
    where: { weekStartDate },
    include: { plannedMeals: true },
  });
  if (!plan) return NextResponse.json({ applied: 0, message: "No plan for that week." });

  const dayOfWeek = Math.round(
    (parseISO(body.date).getTime() - parseISO(weekStartDate).getTime()) / 86400000
  ) + 1;
  const meals = plan.plannedMeals.filter((m) => m.dayOfWeek === dayOfWeek);
  if (meals.length === 0) return NextResponse.json({ applied: 0, message: "Nothing planned for that day." });

  await prisma.diaryEntry.createMany({
    data: meals.map((m) => ({
      date: body.date,
      slot: m.slot,
      foodId: m.foodId,
      recipeId: m.recipeId,
      grams: m.grams,
      servings: m.servings,
      sourcePlannedMealId: m.id,
    })),
  });

  return NextResponse.json({ applied: meals.length, nextDay: format(addDays(parseISO(body.date), 1), "yyyy-MM-dd") });
}
