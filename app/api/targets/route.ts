import { NextResponse } from "next/server";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { deriveStartingTarget } from "@/lib/nutrition-day";

export async function GET() {
  const periods = await prisma.targetPeriod.findMany({ orderBy: { effectiveFrom: "asc" } });
  return NextResponse.json({ periods });
}

interface PostBody {
  effectiveFrom?: string;
  kcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  weeklyWeightChangeKg?: number;
  note?: string;
  derive?: boolean;
}

/** Append-only: a new period never overwrites an old one, so historical days keep scoring
 * against the target that was live when they were logged. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as PostBody;
  const effectiveFrom = body.effectiveFrom ?? format(new Date(), "yyyy-MM-dd");

  let values: { kcal: number; proteinG: number; carbsG: number; fatG: number; note?: string };

  if (body.derive || body.kcal === undefined) {
    values = await deriveStartingTarget();
  } else {
    if (body.proteinG === undefined || body.carbsG === undefined || body.fatG === undefined) {
      return NextResponse.json({ error: "Expected { kcal, proteinG, carbsG, fatG } or { derive: true }." }, { status: 400 });
    }
    values = { kcal: body.kcal, proteinG: body.proteinG, carbsG: body.carbsG, fatG: body.fatG, note: body.note };
  }

  const period = await prisma.targetPeriod.create({
    data: {
      effectiveFrom,
      kcal: values.kcal,
      proteinG: values.proteinG,
      carbsG: values.carbsG,
      fatG: values.fatG,
      weeklyWeightChangeKg: body.weeklyWeightChangeKg,
      note: values.note ?? body.note,
    },
  });

  return NextResponse.json({ period });
}
