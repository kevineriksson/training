import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { diaryForDate, targetsForDate } from "@/lib/nutrition-day";

const SLOTS = ["breakfast", "lunch", "dinner", "snack1", "snack2", "preWorkout", "postWorkout"] as const;
type Slot = (typeof SLOTS)[number];

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  if (!date) return NextResponse.json({ error: "Expected ?date=YYYY-MM-DD" }, { status: 400 });

  const [diary, targets] = await Promise.all([diaryForDate(date), targetsForDate(date)]);
  return NextResponse.json({ date, ...diary, targets });
}

interface DiaryBody {
  id?: string; // client-generated, so the offline queue can retry safely
  date: string;
  slot: Slot;
  foodId?: string;
  recipeId?: string;
  grams?: number;
  servings?: number;
  sourcePlannedMealId?: string;
  // Ad-hoc "quick macros" entry — no Food behind it.
  label?: string;
  kcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  isEstimate?: boolean;
}

export async function POST(request: Request) {
  const body = (await request.json()) as DiaryBody;

  if (!body.date || !body.slot) {
    return NextResponse.json({ error: "Expected { date, slot }." }, { status: 400 });
  }
  if (!SLOTS.includes(body.slot)) {
    return NextResponse.json({ error: `Unknown slot ${body.slot}.` }, { status: 400 });
  }
  const isAdHoc = !body.foodId && !body.recipeId;
  if (isAdHoc && typeof body.kcal !== "number") {
    return NextResponse.json(
      { error: "An entry needs a foodId, a recipeId, or kcal for a quick-macros entry." },
      { status: 400 }
    );
  }
  if (body.foodId && (typeof body.grams !== "number" || body.grams <= 0)) {
    return NextResponse.json({ error: "A food entry needs grams greater than zero." }, { status: 400 });
  }
  if (isAdHoc) {
    const macros = [body.kcal, body.proteinG, body.carbsG, body.fatG];
    if (macros.some((m) => m !== undefined && (typeof m !== "number" || Number.isNaN(m) || m < 0))) {
      return NextResponse.json({ error: "Quick-macros values cannot be negative." }, { status: 400 });
    }
  }

  const data = {
    date: body.date,
    slot: body.slot,
    // Relation scalars are omitted rather than set to null — Prisma's checked create rejects an
    // explicit null for an optional relation.
    ...(body.foodId ? { foodId: body.foodId } : {}),
    ...(body.recipeId ? { recipeId: body.recipeId } : {}),
    ...(body.sourcePlannedMealId ? { sourcePlannedMealId: body.sourcePlannedMealId } : {}),
    grams: body.grams ?? null,
    servings: body.servings ?? (body.recipeId ? 1 : null),
    label: isAdHoc ? body.label?.trim() || null : null,
    kcal: isAdHoc ? body.kcal! : null,
    proteinG: isAdHoc ? body.proteinG ?? 0 : null,
    carbsG: isAdHoc ? body.carbsG ?? 0 : null,
    fatG: isAdHoc ? body.fatG ?? 0 : null,
    // Typed-in macros are a guess unless explicitly said otherwise.
    isEstimate: isAdHoc ? body.isEstimate ?? true : false,
  };

  const entry = body.id
    ? await prisma.diaryEntry.upsert({ where: { id: body.id }, create: { id: body.id, ...data }, update: data })
    : await prisma.diaryEntry.create({ data });

  return NextResponse.json({ entry });
}
