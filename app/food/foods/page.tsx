import { prisma } from "@/lib/prisma";
import { FoodsManager } from "@/components/foods-manager";

export const dynamic = "force-dynamic";

// The library can run to thousands of rows once a food-composition database is imported, so the
// page ships only what's worth seeing cold — favourites and things actually eaten. Everything
// else is reachable through search, which hits the ranked /api/foods endpoint.
const INITIAL_LIMIT = 50;

export default async function FoodsPage() {
  const [favourites, used, total] = await Promise.all([
    prisma.food.findMany({
      where: { isFavourite: true },
      orderBy: { name: "asc" },
      include: { _count: { select: { diaryEntries: true } } },
    }),
    prisma.food.findMany({
      where: { isFavourite: false, diaryEntries: { some: {} } },
      orderBy: { name: "asc" },
      take: INITIAL_LIMIT,
      include: { _count: { select: { diaryEntries: true } } },
    }),
    prisma.food.count(),
  ]);

  const shape = (f: (typeof favourites)[number]) => ({
    id: f.id,
    name: f.name,
    brand: f.brand,
    servingLabel: f.servingLabel,
    servingGrams: f.servingGrams,
    kcalPer100g: f.kcalPer100g,
    proteinPer100g: f.proteinPer100g,
    carbsPer100g: f.carbsPer100g,
    fatPer100g: f.fatPer100g,
    fiberPer100g: f.fiberPer100g,
    isFavourite: f.isFavourite,
    useCount: f._count.diaryEntries,
  });

  return <FoodsManager initialFoods={[...favourites, ...used].map(shape)} totalCount={total} />;
}
