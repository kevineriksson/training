import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Search ranks by how often a food actually gets logged, then favourites, then recency —
 * because the food you ate yesterday is overwhelmingly the food you're logging now.
 */
export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();

  // Composition-database names are comma-separated ("Chicken, breast, raw"), so a phrase match
  // would miss almost everything. Each word has to appear somewhere, in any order.
  const words = query.split(/\s+/).filter(Boolean);

  const foods = await prisma.food.findMany({
    where:
      words.length > 0
        ? {
            AND: words.map((word) => ({
              // Postgres LIKE is case-sensitive (SQLite's was not), so the mode is required or
              // "chicken" would stop matching "Chicken breast".
              OR: [
                { name: { contains: word, mode: "insensitive" as const } },
                { brand: { contains: word, mode: "insensitive" as const } },
              ],
            })),
          }
        : undefined,
    include: { _count: { select: { diaryEntries: true } } },
    take: 200,
  });

  const lastUsed = await prisma.diaryEntry.groupBy({
    by: ["foodId"],
    _max: { date: true },
    where: { foodId: { not: null } },
  });
  const lastUsedByFood = new Map(lastUsed.map((row) => [row.foodId, row._max.date ?? ""]));

  const ranked = foods
    .map((food) => ({
      id: food.id,
      name: food.name,
      brand: food.brand,
      servingLabel: food.servingLabel,
      servingGrams: food.servingGrams,
      kcalPer100g: food.kcalPer100g,
      proteinPer100g: food.proteinPer100g,
      carbsPer100g: food.carbsPer100g,
      fatPer100g: food.fatPer100g,
      fiberPer100g: food.fiberPer100g,
      isFavourite: food.isFavourite,
      useCount: food._count.diaryEntries,
      lastUsed: lastUsedByFood.get(food.id) ?? null,
    }))
    .sort((a, b) => {
      if (a.useCount !== b.useCount) return b.useCount - a.useCount;
      if (a.isFavourite !== b.isFavourite) return a.isFavourite ? -1 : 1;
      if (a.lastUsed !== b.lastUsed) return (b.lastUsed ?? "").localeCompare(a.lastUsed ?? "");
      return a.name.localeCompare(b.name);
    });

  return NextResponse.json({ foods: ranked });
}

interface FoodBody {
  id?: string;
  name: string;
  brand?: string;
  servingLabel?: string;
  servingGrams?: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fiberPer100g?: number;
  isFavourite?: boolean;
}

export async function POST(request: Request) {
  const body = (await request.json()) as FoodBody;

  if (!body.name?.trim()) {
    return NextResponse.json({ error: "A food needs a name." }, { status: 400 });
  }
  const numbers = [body.kcalPer100g, body.proteinPer100g, body.carbsPer100g, body.fatPer100g];
  if (numbers.some((n) => typeof n !== "number" || Number.isNaN(n) || n < 0)) {
    return NextResponse.json({ error: "kcal, protein, carbs and fat per 100g are required and cannot be negative." }, { status: 400 });
  }

  const data = {
    name: body.name.trim(),
    brand: body.brand?.trim() || null,
    servingLabel: body.servingLabel?.trim() || null,
    servingGrams: body.servingGrams,
    kcalPer100g: body.kcalPer100g,
    proteinPer100g: body.proteinPer100g,
    carbsPer100g: body.carbsPer100g,
    fatPer100g: body.fatPer100g,
    fiberPer100g: body.fiberPer100g,
    isFavourite: body.isFavourite ?? false,
  };

  const food = body.id
    ? await prisma.food.update({ where: { id: body.id }, data })
    : await prisma.food.create({ data });

  return NextResponse.json({ food });
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Expected ?id=" }, { status: 400 });

  const usage = await prisma.diaryEntry.count({ where: { foodId: id } });
  if (usage > 0) {
    // Deleting would orphan real logged history; favouriting off is the right move instead.
    return NextResponse.json(
      { error: `This food is used in ${usage} diary ${usage === 1 ? "entry" : "entries"} and can't be deleted.` },
      { status: 409 }
    );
  }

  await prisma.food.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}
