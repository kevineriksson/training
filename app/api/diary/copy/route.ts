import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface CopyBody {
  fromDate: string;
  toDate: string;
  slot?: string; // omit to copy the whole day
}

/** Copy-a-day and copy-a-meal are first-class because most days rhyme with a previous one —
 * re-logging an identical breakfast by hand is the fastest way to stop logging altogether. */
export async function POST(request: Request) {
  const body = (await request.json()) as CopyBody;
  if (!body.fromDate || !body.toDate) {
    return NextResponse.json({ error: "Expected { fromDate, toDate }." }, { status: 400 });
  }
  if (body.fromDate === body.toDate && !body.slot) {
    return NextResponse.json({ error: "Copying a day onto itself would just double it." }, { status: 400 });
  }

  const source = await prisma.diaryEntry.findMany({
    where: { date: body.fromDate, ...(body.slot ? { slot: body.slot as never } : {}) },
  });

  if (source.length === 0) {
    return NextResponse.json({ copied: 0, message: "Nothing logged on that day to copy." });
  }

  await prisma.diaryEntry.createMany({
    data: source.map((entry) => ({
      date: body.toDate,
      slot: entry.slot,
      foodId: entry.foodId,
      recipeId: entry.recipeId,
      grams: entry.grams,
      servings: entry.servings,
      // Ad-hoc entries carry their macros, or a copied day would silently lose them.
      label: entry.label,
      kcal: entry.kcal,
      proteinG: entry.proteinG,
      carbsG: entry.carbsG,
      fatG: entry.fatG,
      isEstimate: entry.isEstimate,
    })),
  });

  return NextResponse.json({ copied: source.length });
}
